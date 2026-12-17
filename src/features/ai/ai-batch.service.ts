import { asc, count } from "drizzle-orm";
import * as AiService from "@/features/ai/ai.service";
import type {
  AiBatchTargetsResult,
  AiEnrichPostInput,
  AiEnrichPostResult,
} from "@/features/ai/ai-batch.schema";
import * as PostRepo from "@/features/posts/data/posts.data";
import * as PostService from "@/features/posts/services/posts.service";
import { convertToPlainText } from "@/features/posts/utils/content";
import { normalizePostContent } from "@/features/posts/utils/normalize-content";
import * as TagRepo from "@/features/tags/data/tags.data";
import * as TagService from "@/features/tags/tags.service";
import type { Result } from "@/lib/errors";
import { err, ok } from "@/lib/errors";
import { PostsTable, PostTagsTable } from "@/lib/db/schema";

type AiBatchErrorReason =
  | "POST_NOT_FOUND"
  | "AI_NOT_CONFIGURED"
  | "AI_GENERATION_FAILED";

const tagKey = (name: string) => name.normalize("NFKC").trim().toLowerCase();

/** Every post with whether it already has a summary or any tags. */
export async function listAiTargets(
  context: DbContext,
): Promise<AiBatchTargetsResult> {
  const [posts, tagged] = await Promise.all([
    context.db
      .select({
        id: PostsTable.id,
        title: PostsTable.title,
        summary: PostsTable.summary,
      })
      .from(PostsTable)
      .orderBy(asc(PostsTable.id)),
    context.db
      .select({ postId: PostTagsTable.postId, total: count() })
      .from(PostTagsTable)
      .groupBy(PostTagsTable.postId),
  ]);
  const taggedIds = new Set(tagged.map((row) => row.postId));
  const items = posts.map((post) => ({
    id: post.id,
    title: post.title,
    hasSummary: Boolean(post.summary?.trim()),
    hasTags: taggedIds.has(post.id),
  }));
  return {
    posts: items,
    total: items.length,
    withSummary: items.filter((item) => item.hasSummary).length,
    withTags: items.filter((item) => item.hasTags).length,
  };
}

/** Existing tags by normalized name, creating any that are missing. */
async function resolveTagIds(context: DbContext, names: Array<string>) {
  const byName = new Map(
    (await TagRepo.getAllTags(context.db)).map((tag) => [
      tagKey(tag.name),
      tag.id,
    ]),
  );
  const ids: Array<number> = [];
  for (const name of names) {
    const key = tagKey(name);
    let id = byName.get(key);
    if (id === undefined) {
      const created = await TagService.createTag(context, { name });
      if (created.error) {
        // Another request may have created it just now: read the list again.
        const fresh = await TagRepo.getAllTags(context.db);
        byName.clear();
        for (const tag of fresh) byName.set(tagKey(tag.name), tag.id);
        id = byName.get(key);
        if (id === undefined) continue;
      } else {
        id = created.data.id;
        byName.set(tagKey(created.data.name), created.data.id);
      }
    }
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * Regenerates a post's summary and/or tags with Workers AI in one request.
 * Existing fields are only overwritten when the matching regenerate flag is
 * set; posts that already have the field are left alone otherwise.
 */
export async function enrichPost(
  context: DbContext & { executionCtx: ExecutionContext },
  input: AiEnrichPostInput,
): Promise<Result<AiEnrichPostResult, { reason: AiBatchErrorReason }>> {
  const post = await PostRepo.findPostById(context.db, input.id);
  if (!post) return err({ reason: "POST_NOT_FOUND" });

  const plainText = convertToPlainText(
    normalizePostContent(post.contentJson),
  ).trim();
  const existingSummary = post.summary?.trim() ?? "";
  const workingTags = post.tags.map((tag) => tag.name);

  const shouldGenerateSummary =
    plainText.length > 0 && (input.regenerateSummary || !existingSummary);
  const shouldGenerateTags =
    (post.title.trim().length > 0 || plainText.length > 0) &&
    (input.regenerateTags || workingTags.length === 0);

  let generatedSummary: string | null = null;
  let generatedTags: Array<string> | null = null;

  if (shouldGenerateSummary) {
    const summaryResult = await AiService.summarizeText(context, plainText);
    if (summaryResult.error) return err(summaryResult.error);
    generatedSummary = summaryResult.data.summary;
  }

  if (shouldGenerateTags) {
    const allTags = await TagRepo.getAllTags(context.db);
    const tagsResult = await AiService.generateTags(
      context,
      {
        title: post.title.trim(),
        summary: (generatedSummary ?? existingSummary) || undefined,
        content: plainText || undefined,
      },
      allTags.map((tag) => tag.name),
    );
    if (tagsResult.error) return err(tagsResult.error);
    generatedTags = tagsResult.data.tags;
  }

  if (generatedSummary === null && generatedTags === null) {
    return ok({
      id: post.id,
      title: post.title,
      summaryUpdated: false,
      tagsUpdated: false,
      published: false,
      publishFailed: false,
    });
  }

  let saveToken = post.saveToken;
  let summaryUpdated = false;

  if (generatedSummary !== null) {
    let updated = await PostService.updatePost(context, {
      id: post.id,
      data: { summary: generatedSummary },
      saveToken,
      contentFormat: "json",
    });
    if (updated.error?.reason === "EDIT_CONFLICT") {
      // Another save landed while the AI was running; only summary changes,
      // so retry once against the current draft.
      updated = await PostService.updatePost(context, {
        id: post.id,
        data: { summary: generatedSummary },
        contentFormat: "json",
      });
    }
    if (updated.error) {
      if (updated.error.reason === "POST_NOT_FOUND") {
        return err({ reason: "POST_NOT_FOUND" });
      }
    } else {
      saveToken = updated.data.saveToken;
      summaryUpdated = true;
    }
  }

  let tagsUpdated = false;
  if (generatedTags !== null) {
    const tagIds = await resolveTagIds(context, generatedTags);
    if (tagIds.length > 0) {
      const result = await TagService.setPostTags(context, {
        postId: post.id,
        tagIds,
        saveToken,
      });
      if (result.error) {
        if (result.error.reason === "EDIT_CONFLICT") {
          // A concurrent save replaced the token; retry once unconditionally.
          const retry = await TagService.setPostTags(context, {
            postId: post.id,
            tagIds,
          });
          if (!retry.error) {
            tagsUpdated = true;
            saveToken = retry.data.saveToken;
          }
        } else if (result.error.reason === "POST_NOT_FOUND") {
          return err({ reason: "POST_NOT_FOUND" });
        }
      } else {
        tagsUpdated = true;
        saveToken = result.data.saveToken;
      }
    }
  }

  // A live post should show the generated summary and tags right away, so
  // republish it now instead of leaving unpublished changes behind.
  let published = false;
  let publishFailed = false;
  if ((summaryUpdated || tagsUpdated) && post.status === "published") {
    let publishResult = await PostService.publishPost(context, {
      id: post.id,
      saveToken,
    });
    if (publishResult.error?.reason === "EDIT_CONFLICT") {
      publishResult = await PostService.publishPost(context, { id: post.id });
    }
    if (publishResult.error) {
      publishFailed = true;
    } else {
      published = true;
    }
  }

  return ok({
    id: post.id,
    title: post.title,
    summaryUpdated,
    tagsUpdated,
    published,
    publishFailed,
  });
}

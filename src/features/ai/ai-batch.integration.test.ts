import { createAdminTestContext, seedUser } from "tests/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as AiBatchService from "@/features/ai/ai-batch.service";
import * as PostService from "@/features/posts/services/posts.service";
import * as PostRepo from "@/features/posts/data/posts.data";
import * as TagService from "@/features/tags/tags.service";
import * as CategoryService from "@/features/categories/categories.service";
import * as CategoryRepo from "@/features/categories/data/categories.data";
import { unwrap } from "@/lib/errors";

function fakeAi() {
  return {
    run: vi.fn(
      async (
        _model: string,
        input: { messages: Array<{ content: string }> },
      ) => {
        const system = input.messages[0]?.content ?? "";
        const sent = JSON.stringify(input.messages);
        const user = input.messages[1]?.content ?? "";
        if (system.includes("摘要")) {
          return { response: "这是一段由 AI 生成的测试摘要。" };
        }
        if (system.includes("分类匹配")) {
          return {
            response: user.includes('"新分类"')
              ? '{"match":null}'
              : '{"match":"技术"}',
          };
        }
        if (system.includes("文章分类专家")) {
          return {
            response: sent.includes("没有摘要的文章")
              ? '{"category":"新分类"}'
              : '{"category":"技术"}',
          };
        }
        if (system.includes("标签匹配")) {
          return {
            response:
              '{"matches":[{"candidate":"前端","existing":"前端"},{"candidate":"AI","existing":null}]}',
          };
        }
        return { response: '{"tags":["前端","AI"]}' };
      },
    ),
  };
}

describe("AiBatchService", () => {
  let context: ReturnType<typeof createAdminTestContext>;

  beforeEach(async () => {
    context = createAdminTestContext();
    await seedUser(context.db, context.session.user);
    (context.env as unknown as { AI: ReturnType<typeof fakeAi> }).AI = fakeAi();
  });

  async function createPost(title: string, summary?: string) {
    const { id } = await PostService.createEmptyPost(context);
    unwrap(
      await PostService.updatePost(context, {
        id,
        data: {
          title,
          slug: `ai-batch-${id}`,
          summary,
          contentJson: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: `关于${title}的正文内容。` }],
              },
            ],
          },
        },
        contentFormat: "json",
      }),
    );
    return id;
  }

  it("lists targets and only fills missing summary, tags and category by default", async () => {
    const missing = await createPost("没有摘要的文章");
    const complete = await createPost("已有摘要的文章", "已有摘要");
    const tag = await TagService.createTag(context, { name: "前端" });
    const category = await CategoryService.createCategory(context, {
      name: "技术",
    });
    const categoryId = unwrap(category).id;
    expect(
      (
        await TagService.setPostTags(context, {
          postId: complete,
          tagIds: [unwrap(tag).id],
        })
      ).error,
    ).toBeFalsy();
    expect(
      (
        await PostService.updatePost(context, {
          id: complete,
          data: { categoryId },
        })
      ).error,
    ).toBeFalsy();

    const targets = await AiBatchService.listAiTargets(context);
    expect(targets.total).toBe(2);
    expect(targets.withSummary).toBe(1);
    expect(targets.withTags).toBe(1);
    expect(targets.withCategory).toBe(1);
    expect(targets.posts.find((post) => post.id === missing)).toMatchObject({
      hasSummary: false,
      hasTags: false,
      hasCategory: false,
    });
    expect(targets.posts.find((post) => post.id === complete)).toMatchObject({
      hasSummary: true,
      hasTags: true,
      hasCategory: true,
    });

    const skipped = await AiBatchService.enrichPost(context, {
      id: complete,
      regenerateSummary: false,
      regenerateTags: false,
      regenerateCategory: false,
    });
    expect(skipped.data).toMatchObject({
      summaryUpdated: false,
      tagsUpdated: false,
      categoryUpdated: false,
    });

    const filled = unwrap(
      await AiBatchService.enrichPost(context, {
        id: missing,
        regenerateSummary: false,
        regenerateTags: false,
        regenerateCategory: false,
      }),
    );
    expect(filled).toMatchObject({
      summaryUpdated: true,
      tagsUpdated: true,
      categoryUpdated: true,
    });

    const stored = await PostRepo.findPostById(context.db, missing);
    expect(stored?.summary).toBe("这是一段由 AI 生成的测试摘要。");
    expect(stored?.tags.map((item) => item.name).sort()).toEqual([
      "AI",
      "前端",
    ]);
    expect(stored?.categoryId).not.toBeNull();
    const categories = await CategoryRepo.getAllCategoriesWithCount(context.db);
    expect(categories.map((item) => item.name)).toContain("新分类");

    const regenerated = unwrap(
      await AiBatchService.enrichPost(context, {
        id: complete,
        regenerateSummary: true,
        regenerateTags: true,
        regenerateCategory: true,
      }),
    );
    expect(regenerated).toMatchObject({
      summaryUpdated: true,
      tagsUpdated: true,
      categoryUpdated: true,
    });
    const storedComplete = await PostRepo.findPostById(context.db, complete);
    expect(storedComplete?.summary).toBe("这是一段由 AI 生成的测试摘要。");
    expect(storedComplete?.tags.map((item) => item.name).sort()).toEqual([
      "AI",
      "前端",
    ]);
    expect(storedComplete?.categoryId).toBe(categoryId);
  });

  it("republishes a live post automatically when AI updates it", async () => {
    const id = await createPost("已发布文章", "旧摘要");
    unwrap(await PostService.publishPost(context, { id }));
    const result = unwrap(
      await AiBatchService.enrichPost(context, {
        id,
        regenerateSummary: true,
        regenerateTags: false,
        regenerateCategory: false,
      }),
    );
    expect(result.summaryUpdated).toBe(true);
    const stored = await PostRepo.findPostById(context.db, id);
    expect(stored?.summary).toBe("这是一段由 AI 生成的测试摘要。");
    const published = await PostRepo.findPostById(context.db, id);
    expect(JSON.stringify(published?.publicSnapshotJson ?? "")).toContain(
      "这是一段由 AI 生成的测试摘要。",
    );
  });
});

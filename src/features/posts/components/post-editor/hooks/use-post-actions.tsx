import { ORPCError } from "@orpc/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { JSONContent } from "@tiptap/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/lib/toast";
import type { PostEditorData } from "@/features/posts/components/post-editor/types";
import {
  AI_CATEGORY_INPUT_MAX_CHARS,
  AI_SUMMARY_INPUT_MAX_CHARS,
  AI_TAGS_INPUT_MAX_CHARS,
} from "@/features/ai/ai.constants";
import { categoryOptionsQuery } from "@/features/categories/queries";
import {
  convertToPlainText,
  FALLBACK_SLUG,
  slugify,
} from "@/features/posts/utils/content";
import { tagsAdminQueryOptions } from "@/features/tags/queries";
import {
  isValidPostSlug,
  truncateGeneratedSlug,
} from "@/features/posts/utils/post-fields";
import { orpc, orpcClient } from "@/lib/orpc";
import { useDebounce } from "@/hooks/use-debounce";
import { m } from "@/paraglide/messages";
import {
  invalidatePostQueries,
  useUnpublishPost,
} from "../../post-manager/hooks";
import {
  BLOB_UPLOADING_ERROR,
  discardErrorMessage,
  CONTENT_TOO_LARGE_ERROR,
  EDIT_CONFLICT_ERROR,
  editConflictOf,
  publishErrorMessage,
  shouldAutogenerateSlug,
} from "../post-editor.model";
import type { PostState } from "../../post-state";
import type { EditConflict } from "../types";

interface UsePostActionsOptions {
  postId: number;
  post: PostEditorData;
  setPost: React.Dispatch<React.SetStateAction<PostEditorData>>;
  setError: (error: string | null) => void;
  flush: () => Promise<void>;
  /** Whether a save was refused; publishing waits until it is resolved. */
  conflicted: boolean;
  /** Another post uses the slug, so autosave left it out. */
  slugTaken: boolean;
  getSaveToken: () => string;
  acceptSaveToken: (saveToken: string) => void;
  reportConflict: (conflict: EditConflict) => void;
  /** How the post stands now; publishing says what it just made public. */
  state: PostState;
  /** Mounts the editor afresh with the post as stored. */
  reload: () => Promise<void>;
  /** Reads the body as it is right now, including edits not saved yet. */
  getContent: () => JSONContent | null;
}

export function usePostActions({
  postId,
  post,
  setPost,
  setError,
  flush,
  conflicted,
  slugTaken,
  getSaveToken,
  acceptSaveToken,
  reportConflict,
  state,
  reload,
  getContent,
}: UsePostActionsOptions) {
  const queryClient = useQueryClient();
  const stateRef = useRef(state);
  stateRef.current = state;

  const [processState, setProcessState] = useState<
    "IDLE" | "PROCESSING" | "SUCCESS"
  >("IDLE");
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);
  const [isGeneratingTags, setIsGeneratingTags] = useState(false);
  const [isGeneratingCategory, setIsGeneratingCategory] = useState(false);
  const generatingSummaryRef = useRef(false);
  const generatingTagsRef = useRef(false);
  const generatingCategoryRef = useRef(false);

  const aiErrorDescription = useCallback((error: unknown) => {
    if (error instanceof ORPCError && error.code === "AI_NOT_CONFIGURED") {
      return m.editor_ai_not_configured();
    }
    return m.editor_ai_failed_desc();
  }, []);

  const handleGenerateSummary = useCallback(async () => {
    if (generatingSummaryRef.current) return;
    const content = convertToPlainText(getContent())
      .trim()
      .slice(0, AI_SUMMARY_INPUT_MAX_CHARS);
    if (!content) {
      toast.error(m.editor_ai_summary_empty(), {
        description: m.editor_ai_summary_empty_desc(),
      });
      return;
    }
    generatingSummaryRef.current = true;
    setIsGeneratingSummary(true);
    try {
      const { summary } = await orpcClient.posts.admin.generateSummary({
        content,
      });
      setPost((prev) => ({ ...prev, summary }));
      toast.success(m.editor_ai_summary_done());
    } catch (error) {
      toast.error(m.editor_ai_summary_failed(), {
        description: aiErrorDescription(error),
      });
    } finally {
      generatingSummaryRef.current = false;
      setIsGeneratingSummary(false);
    }
  }, [aiErrorDescription, getContent, setPost]);

  const handleGenerateTags = useCallback(async () => {
    if (generatingTagsRef.current) return;
    const title = post.title.trim();
    const content = convertToPlainText(getContent())
      .trim()
      .slice(0, AI_TAGS_INPUT_MAX_CHARS);
    if (!title && !content) {
      toast.error(m.editor_ai_tags_empty(), {
        description: m.editor_ai_tags_empty_desc(),
      });
      return;
    }
    generatingTagsRef.current = true;
    setIsGeneratingTags(true);
    try {
      const tagsQuery = tagsAdminQueryOptions();
      const allTags = await queryClient.fetchQuery(tagsQuery);
      const { tags } = await orpcClient.tags.admin.generate({
        title,
        summary: post.summary.trim() || undefined,
        content: content || undefined,
        existingTags: allTags.map((tag) => tag.name),
      });
      const tagKey = (name: string) => name.normalize("NFKC").toLowerCase();
      const idsByName = new Map(
        allTags.map((tag) => [tagKey(tag.name), tag.id]),
      );
      let createdAny = false;
      const suggestedIds: Array<number> = [];
      for (const name of tags) {
        const key = tagKey(name);
        let id = idsByName.get(key);
        if (id === undefined) {
          try {
            const created = await orpcClient.tags.admin.create({ name });
            id = created.id;
            idsByName.set(tagKey(created.name), created.id);
            createdAny = true;
          } catch (error) {
            if (
              !(
                error instanceof ORPCError &&
                error.code === "TAG_NAME_ALREADY_EXISTS"
              )
            ) {
              throw error;
            }
            await queryClient.invalidateQueries({
              queryKey: tagsQuery.queryKey,
            });
            const fresh = await queryClient.fetchQuery(tagsQuery);
            const found = fresh.find((tag) => tagKey(tag.name) === key);
            if (!found) continue;
            id = found.id;
          }
        }
        if (!suggestedIds.includes(id)) suggestedIds.push(id);
      }
      if (createdAny) {
        void queryClient.invalidateQueries({ queryKey: tagsQuery.queryKey });
      }
      const newIds = suggestedIds.filter((id) => !post.tagIds.includes(id));
      if (newIds.length === 0) {
        toast.info(m.editor_ai_tags_none());
        return;
      }
      setPost((prev) => {
        const existing = new Set(prev.tagIds);
        return {
          ...prev,
          tagIds: [...prev.tagIds, ...newIds.filter((id) => !existing.has(id))],
        };
      });
      toast.success(m.editor_ai_tags_done(), {
        description: m.editor_ai_tags_added({ count: newIds.length }),
      });
    } catch (error) {
      toast.error(m.editor_ai_tags_failed(), {
        description: aiErrorDescription(error),
      });
    } finally {
      generatingTagsRef.current = false;
      setIsGeneratingTags(false);
    }
  }, [
    aiErrorDescription,
    getContent,
    post.summary,
    post.tagIds,
    post.title,
    queryClient,
    setPost,
  ]);

  const handleGenerateCategory = useCallback(async () => {
    if (generatingCategoryRef.current) return;
    const title = post.title.trim();
    const content = convertToPlainText(getContent())
      .trim()
      .slice(0, AI_CATEGORY_INPUT_MAX_CHARS);
    if (!title && !content) {
      toast.error(m.editor_ai_category_empty(), {
        description: m.editor_ai_category_empty_desc(),
      });
      return;
    }
    generatingCategoryRef.current = true;
    setIsGeneratingCategory(true);
    try {
      const allCategories = await queryClient.fetchQuery(categoryOptionsQuery);
      const { category } = await orpcClient.posts.admin.generateCategory({
        title,
        summary: post.summary.trim() || undefined,
        content: content || undefined,
        existingCategories: allCategories.map((item) => item.name),
      });
      const key = (name: string) => name.normalize("NFKC").trim().toLowerCase();
      let categoryId = allCategories.find(
        (item) => key(item.name) === key(category),
      )?.id;
      if (categoryId === undefined) {
        try {
          const created = await orpcClient.categories.admin.create({
            name: category,
          });
          categoryId = created.id;
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: orpc.categories.key() }),
            queryClient.invalidateQueries({ queryKey: orpc.posts.list.key() }),
            queryClient.invalidateQueries({
              queryKey: orpc.posts.admin.list.key(),
            }),
          ]);
        } catch (error) {
          if (
            !(
              error instanceof ORPCError &&
              error.code === "CATEGORY_NAME_ALREADY_EXISTS"
            )
          ) {
            throw error;
          }
          await queryClient.invalidateQueries({
            queryKey: categoryOptionsQuery.queryKey,
          });
          const fresh = await queryClient.fetchQuery(categoryOptionsQuery);
          categoryId = fresh.find(
            (item) => key(item.name) === key(category),
          )?.id;
        }
      }
      if (categoryId === undefined) {
        toast.error(m.editor_ai_category_failed(), {
          description: m.editor_ai_failed_desc(),
        });
        return;
      }
      setPost((prev) => ({ ...prev, categoryId }));
      toast.success(m.editor_ai_category_done(), {
        description: m.editor_ai_category_selected({ name: category }),
      });
    } catch (error) {
      toast.error(m.editor_ai_category_failed(), {
        description: aiErrorDescription(error),
      });
    } finally {
      generatingCategoryRef.current = false;
      setIsGeneratingCategory(false);
    }
  }, [
    aiErrorDescription,
    getContent,
    post.summary,
    post.title,
    queryClient,
    setPost,
  ]);

  const canPublish = useMemo(() => {
    if (conflicted) return false;
    // Autosave leaves a slug the API would refuse unsaved, so publishing
    // would put the previous one live.
    if (!isValidPostSlug(post.slug) || slugTaken) return false;
    if (!post.publishedAt) return true;
    return post.publishedAt.toISOString().slice(0, 10) <= post.serverToday;
  }, [conflicted, post.publishedAt, post.serverToday, post.slug, slugTaken]);

  const lastAutoSlugRef = useRef<string | null>(null);
  const queuedTitleRef = useRef<string | null>(null);
  const prevTitleRef = useRef(post.title);
  const isFirstTitleMount = useRef(true);
  const slugGenerationMode = useRef<"manual" | "auto">("manual");
  const latestSlugRef = useRef(post.slug);
  const latestTitleRef = useRef(post.title);
  const publishedRef = useRef(false);
  latestSlugRef.current = post.slug;
  latestTitleRef.current = post.title;
  // `publishedAt` arrives on reload after the first publish and survives an
  // unpublish; `hasPublicSnapshot` covers the session that first publishes.
  publishedRef.current = post.hasPublicSnapshot || post.publishedAt !== null;
  const debouncedTitle = useDebounce(post.title, 500);

  const publishMutation = useMutation({
    mutationFn: () =>
      orpcClient.posts.admin.publish({ id: postId, saveToken: getSaveToken() }),
    onSuccess: (result) => {
      acceptSaveToken(result.saveToken);
      toast.success(
        stateRef.current === "published-changed"
          ? m.editor_toast_published_changes()
          : m.editor_toast_published(),
      );
      setPost((prev) => ({ ...prev, hasPublicSnapshot: true }));
      setProcessState("SUCCESS");
      void invalidatePostQueries(queryClient, postId);
      setTimeout(() => {
        setProcessState("IDLE");
      }, 3000);
    },
    onError: (error) => {
      const found = editConflictOf(error);
      if (found) reportConflict(found);
      else toast.error(publishErrorMessage(error));
      setProcessState("IDLE");
    },
  });

  const { mutate: unpublish } = useUnpublishPost({
    onSuccess: (result) => {
      acceptSaveToken(result.saveToken);
      setPost((prev) => ({ ...prev, hasPublicSnapshot: false }));
      setProcessState("SUCCESS");
      setTimeout(() => {
        setProcessState("IDLE");
      }, 3000);
    },
    onError: () => setProcessState("IDLE"),
  });

  const handlePublish = useCallback(async () => {
    if (processState !== "IDLE") return;
    setProcessState("PROCESSING");
    try {
      await flush();
    } catch (error) {
      const reason = error instanceof Error ? error.message : "";
      // A body too large to save was already explained by the save itself.
      if (
        reason !== EDIT_CONFLICT_ERROR &&
        reason !== CONTENT_TOO_LARGE_ERROR
      ) {
        toast.error(
          reason === BLOB_UPLOADING_ERROR
            ? m.editor_action_image_uploading()
            : m.editor_action_publish_failed(),
        );
      }
      setProcessState("IDLE");
      return;
    }
    publishMutation.mutate();
  }, [flush, processState, publishMutation]);

  const handleUnpublish = useCallback(async () => {
    if (processState !== "IDLE" || conflicted) return;
    setProcessState("PROCESSING");
    // Unpublishing replaces the token too, so edits still waiting go first.
    try {
      await flush();
    } catch (error) {
      if (!(error instanceof Error && error.message === EDIT_CONFLICT_ERROR)) {
        toast.error(m.editor_action_unpublish_failed());
      }
      setProcessState("IDLE");
      return;
    }
    unpublish(postId);
  }, [conflicted, flush, postId, processState, unpublish]);

  const handleDiscard = useCallback(async () => {
    if (processState !== "IDLE" || conflicted) return;
    setProcessState("PROCESSING");
    // Edits still waiting are saved first, so the token stated is the current
    // one and they land in the version kept before the discard.
    try {
      await flush();
    } catch (error) {
      if (!(error instanceof Error && error.message === EDIT_CONFLICT_ERROR)) {
        toast.error(m.editor_action_discard_failed());
      }
      setProcessState("IDLE");
      return;
    }
    let discarded: { saveToken: string };
    try {
      discarded = await orpcClient.posts.admin.discardChanges({
        id: postId,
        saveToken: getSaveToken(),
      });
    } catch (error) {
      const found = editConflictOf(error);
      if (found) reportConflict(found);
      else toast.error(discardErrorMessage(error));
      // Whatever the server refused over, what is shown may be out of date.
      void invalidatePostQueries(queryClient, postId);
      setProcessState("IDLE");
      return;
    }
    acceptSaveToken(discarded.saveToken);
    void invalidatePostQueries(queryClient, postId);
    try {
      await reload();
    } catch {
      toast.error(m.editor_conflict_reload_failed());
      setProcessState("IDLE");
      return;
    }
    toast.success(m.editor_discard_toast_done());
    setProcessState("IDLE");
  }, [
    acceptSaveToken,
    conflicted,
    flush,
    getSaveToken,
    postId,
    processState,
    queryClient,
    reload,
    reportConflict,
  ]);

  const slugMutation = useMutation({
    mutationFn: (title: string) =>
      orpcClient.posts.admin.generateSlug({
        title,
        excludeId: postId,
      }),
    onSuccess: (result) => {
      lastAutoSlugRef.current = result.slug;
      setPost((prev) => ({ ...prev, slug: result.slug }));
      if (slugGenerationMode.current === "manual") {
        toast.success(m.editor_action_slug_set(), {
          description: m.editor_action_slug_set_desc({ slug: result.slug }),
        });
      }
    },
    onSettled: (_data, error) => {
      if (error) {
        console.error("Slug generation failed:", error);
        setError(m.editor_action_slug_error());
        const fallbackSlug =
          truncateGeneratedSlug(slugify(latestTitleRef.current)) ||
          FALLBACK_SLUG;
        lastAutoSlugRef.current = fallbackSlug;
        setPost((prev) => ({ ...prev, slug: fallbackSlug }));
      }
      const queuedTitle = queuedTitleRef.current;
      queuedTitleRef.current = null;
      if (
        queuedTitle &&
        shouldAutogenerateSlug(
          latestSlugRef.current,
          lastAutoSlugRef.current,
          publishedRef.current,
        )
      ) {
        slugGenerationMode.current = "auto";
        slugMutation.mutate(queuedTitle);
      }
    },
  });

  const lockSlug = () => {
    lastAutoSlugRef.current = null;
  };

  useEffect(() => {
    if (isFirstTitleMount.current) {
      isFirstTitleMount.current = false;
      prevTitleRef.current = debouncedTitle;
      return;
    }

    if (debouncedTitle === prevTitleRef.current) {
      return;
    }
    prevTitleRef.current = debouncedTitle;

    if (!debouncedTitle.trim()) {
      return;
    }
    if (
      !shouldAutogenerateSlug(
        latestSlugRef.current,
        lastAutoSlugRef.current,
        publishedRef.current,
      )
    ) {
      return;
    }
    if (slugMutation.isPending) {
      queuedTitleRef.current = debouncedTitle;
      return;
    }
    slugGenerationMode.current = "auto";
    slugMutation.mutate(debouncedTitle);
  }, [debouncedTitle, slugMutation]);

  const handleGenerateSlug = () => {
    if (!post.title.trim()) {
      setError(m.editor_action_title_empty());
      return;
    }
    slugGenerationMode.current = "manual";
    slugMutation.mutate(post.title);
  };

  return {
    isGeneratingSlug: slugMutation.isPending,
    isGeneratingSummary,
    isGeneratingTags,
    isGeneratingCategory,
    handleGenerateSlug,
    handleGenerateSummary,
    handleGenerateTags,
    handleGenerateCategory,
    handlePublish,
    handleUnpublish,
    handleDiscard,
    processState,
    canPublish,
    lockSlug,
  };
}

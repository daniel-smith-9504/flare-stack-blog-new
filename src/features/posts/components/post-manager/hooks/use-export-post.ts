import { useMutation } from "@tanstack/react-query";
import { downloadTextFile } from "@/lib/download";
import { orpcClient } from "@/lib/orpc";
import { toast } from "@/lib/toast";
import {
  markdownExportFileName,
  postToMarkdown,
} from "@/features/posts/utils/export-markdown";
import { m } from "@/paraglide/messages";
import type { AdminPostListItem } from "../types";

/**
 * Exports a Post as a Markdown file. The row carries the Post's fields; its
 * body is read as Markdown, since the list leaves bodies out.
 */
export function useExportPost() {
  return useMutation({
    mutationFn: async (post: AdminPostListItem) => {
      const detail = await orpcClient.posts.admin.get({
        id: post.id,
        contentFormat: "markdown",
      });
      downloadTextFile(
        markdownExportFileName(detail),
        postToMarkdown({
          title: detail.title,
          slug: detail.slug,
          summary: detail.summary,
          status: detail.status,
          publishedAt: detail.publishedAt,
          category: post.category,
          tags: post.tags,
          contentMarkdown: detail.contentMarkdown,
        }),
      );
      return post;
    },
    onSuccess: (post) => {
      toast.success(
        m.admin_posts_toast_exported({
          title: post.title.trim() || m.common_untitled(),
        }),
      );
    },
    onError: () => {
      toast.error(m.admin_posts_toast_export_failed());
    },
  });
}

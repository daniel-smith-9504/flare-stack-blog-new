import type { JSONContent } from "@tiptap/core";
import { postContentToMarkdown } from "./post-markdown";

/**
 * A Post written out as a Markdown file: its fields as front matter (the same
 * `title:` the import reads back), then its body as Markdown. Images keep the
 * addresses the body stores, so a Media path stays a Media path and another
 * site's image stays its web address.
 */
export interface ExportedPost {
  title: string;
  slug: string;
  summary?: string | null;
  status?: string;
  publishedAt?: Date | string | null;
  category?: { name: string } | null;
  tags?: ReadonlyArray<{ name: string }>;
  contentMarkdown?: string | null;
  contentJson?: JSONContent | null;
}

/** A YAML scalar: JSON's double-quoted string is one, escapes and all. */
function quoted(value: string) {
  return JSON.stringify(value);
}

function publishedOn(value: Date | string | null | undefined) {
  if (value == null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function postToMarkdown(post: ExportedPost): string {
  const lines = ["---", `title: ${quoted(post.title)}`];
  if (post.slug.trim()) lines.push(`slug: ${quoted(post.slug)}`);
  const summary = post.summary?.trim();
  if (summary) lines.push(`summary: ${quoted(summary)}`);
  if (post.status === "published") {
    const date = publishedOn(post.publishedAt);
    if (date) lines.push(`publishedAt: ${quoted(date)}`);
  }
  const category = post.category?.name.trim();
  if (category) lines.push(`category: ${quoted(category)}`);
  if (post.tags && post.tags.length > 0)
    lines.push(
      `tags: [${post.tags.map((tag) => quoted(tag.name)).join(", ")}]`,
    );
  lines.push("---");
  const body = (
    post.contentMarkdown ??
    postContentToMarkdown(post.contentJson ?? null) ??
    ""
  ).trim();
  return body ? `${lines.join("\n")}\n\n${body}\n` : `${lines.join("\n")}\n`;
}

/** The name a Post's Markdown file downloads under: its link, made safe for a file system. */
export function markdownExportFileName(post: {
  slug?: string | null;
  title?: string | null;
  id?: number;
}): string {
  const base = (
    post.slug?.trim() ||
    post.title?.trim() ||
    `post-${post.id ?? ""}`
  )
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "");
  return `${base || "post"}.md`;
}

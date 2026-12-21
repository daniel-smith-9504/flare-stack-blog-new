import { describe, expect, it } from "vitest";
import { markdownExportFileName, postToMarkdown } from "./export-markdown";

describe("postToMarkdown", () => {
  it("writes the fields as front matter, then the body", () => {
    const markdown = postToMarkdown({
      title: 'Hello "world"',
      slug: "hello-world",
      summary: "A short note",
      status: "published",
      publishedAt: new Date("2026-12-21T08:00:00.000Z"),
      category: { name: "Notes" },
      tags: [{ name: "Rust" }, { name: "Go" }],
      contentMarkdown: "## 标题\n\n正文\n",
    });
    expect(markdown).toBe(
      [
        "---",
        'title: "Hello \\"world\\""',
        'slug: "hello-world"',
        'summary: "A short note"',
        'publishedAt: "2026-12-21T08:00:00.000Z"',
        'category: "Notes"',
        'tags: ["Rust", "Go"]',
        "---",
        "",
        "## 标题",
        "",
        "正文",
        "",
      ].join("\n"),
    );
  });

  it("leaves out the optional fields a post does not have", () => {
    const markdown = postToMarkdown({
      title: "Draft",
      slug: "draft",
      summary: "  ",
      status: "draft",
      publishedAt: new Date("2026-12-21T08:00:00.000Z"),
      category: null,
      tags: [],
      contentMarkdown: null,
    });
    expect(markdown).toBe('---\ntitle: "Draft"\nslug: "draft"\n---\n');
  });

  it("turns a JSON body into Markdown when no Markdown body is given", () => {
    const markdown = postToMarkdown({
      title: "Body",
      slug: "body",
      contentJson: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "Hi" }],
          },
          { type: "paragraph", content: [{ type: "text", text: "There" }] },
        ],
      },
    });
    expect(markdown).toBe(
      '---\ntitle: "Body"\nslug: "body"\n---\n\n## Hi\n\nThere\n',
    );
  });
});

describe("markdownExportFileName", () => {
  it("names the file after the slug, made safe for the file system", () => {
    expect(markdownExportFileName({ slug: "hello-world", title: "x" })).toBe(
      "hello-world.md",
    );
    expect(markdownExportFileName({ slug: "a/b:c*d?" })).toBe("a-b-c-d-.md");
  });

  it("falls back to the title, then to the id", () => {
    expect(markdownExportFileName({ slug: null, title: "我的文章" })).toBe(
      "我的文章.md",
    );
    expect(markdownExportFileName({ slug: "", title: " ", id: 7 })).toBe(
      "post-7.md",
    );
  });
});

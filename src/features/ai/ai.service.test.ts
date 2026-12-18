import { describe, expect, it } from "vitest";
import {
  cleanSummary,
  generateCategory,
  generateTags,
  parseCategoryName,
  parseTags,
  readGeneratedText,
  summarizeText,
} from "./ai.service";

function contextWithAi(
  run: (model: string, inputs: unknown) => Promise<unknown>,
) {
  return {
    env: { AI: { run } },
  } as unknown as BaseContext;
}

const chatReply = (content: string) => ({
  choices: [{ message: { role: "assistant", content } }],
});

describe("readGeneratedText", () => {
  it("reads OpenAI-style chat completions", () => {
    expect(readGeneratedText(chatReply("hello"))).toBe("hello");
  });

  it("reads plain responses and content parts", () => {
    expect(readGeneratedText({ response: "legacy" })).toBe("legacy");
    expect(readGeneratedText("raw")).toBe("raw");
    expect(
      readGeneratedText({
        choices: [{ message: { content: [{ type: "text", text: "a" }, "b"] } }],
      }),
    ).toBe("ab");
    expect(readGeneratedText({ output_text: "out" })).toBe("out");
  });

  it("returns an empty string for nothing usable", () => {
    expect(readGeneratedText(null)).toBe("");
    expect(readGeneratedText({ choices: [] })).toBe("");
    expect(
      readGeneratedText({ choices: [{ message: { content: "  " } }] }),
    ).toBe("");
  });
});

describe("cleanSummary", () => {
  it("strips labels, quotes, code fences and control characters", () => {
    expect(cleanSummary("摘要：这是一段\u200b总结。")).toBe("这是一段总结。");
    expect(cleanSummary("```text\nSummary: “A short summary.”\n```")).toBe(
      "A short summary.",
    );
  });

  it("collapses whitespace and caps the length", () => {
    expect(cleanSummary("one\n\n two   three")).toBe("one two three");
    const long = cleanSummary("字".repeat(400));
    expect(long.length).toBeLessThanOrEqual(300);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("parseTags", () => {
  it("reads a JSON object, an array or fenced JSON", () => {
    expect(parseTags('{"tags":["写作","Cloudflare"]}')).toEqual([
      "写作",
      "Cloudflare",
    ]);
    expect(parseTags('```json\n["A", "B"]\n```')).toEqual(["A", "B"]);
    expect(parseTags('Here you go: {"tags":["AI"]} thanks')).toEqual(["AI"]);
  });

  it("deduplicates ignoring case and drops unusable names", () => {
    expect(
      parseTags(
        JSON.stringify({
          tags: [
            "#Vue",
            "vue",
            "x".repeat(51),
            "a\u0000b",
            " TypeScript ",
            "VUE",
          ],
        }),
      ),
    ).toEqual(["Vue", "TypeScript"]);
  });

  it("keeps at most three tags and falls back to a bare list", () => {
    expect(parseTags('{"tags":["a","b","c","d"]}')).toEqual(["a", "b", "c"]);
    expect(parseTags("Alpha\nBeta，Gamma")).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(parseTags("not json at all")).toEqual(["not json at all"]);
    expect(parseTags("")).toEqual([]);
  });
});

describe("summarizeText", () => {
  it("calls Workers AI with the post text and returns the summary", async () => {
    const calls: Array<{ model: string; inputs: unknown }> = [];
    const context = contextWithAi(async (model, inputs) => {
      calls.push({ model, inputs });
      return chatReply("摘要：这是一段简洁的摘要。");
    });
    const result = await summarizeText(context, "  Post body  ");
    expect(result).toEqual({
      data: { summary: "这是一段简洁的摘要。" },
      error: null,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.model).toBe("@cf/zai-org/glm-4.7-flash");
    const inputs = calls[0]?.inputs as {
      messages: Array<{ role: string; content: string }>;
      chat_template_kwargs: { enable_thinking: boolean };
    };
    expect(inputs.messages[1]?.content).toBe("Post body");
    expect(inputs.chat_template_kwargs.enable_thinking).toBe(false);
  });

  it("reports a missing AI binding", async () => {
    const context = { env: {} } as unknown as BaseContext;
    expect(await summarizeText(context, "text")).toEqual({
      data: null,
      error: { reason: "AI_NOT_CONFIGURED" },
    });
  });

  it("reports an empty or failed generation", async () => {
    const empty = contextWithAi(async () => chatReply("   "));
    expect(await summarizeText(empty, "text")).toEqual({
      data: null,
      error: { reason: "AI_GENERATION_FAILED" },
    });
    expect(await summarizeText(empty, "   ")).toEqual({
      data: null,
      error: { reason: "AI_GENERATION_FAILED" },
    });
    const failing = contextWithAi(async () => {
      throw new Error("no neurons left");
    });
    expect(await summarizeText(failing, "text")).toEqual({
      data: null,
      error: { reason: "AI_GENERATION_FAILED" },
    });
  });
});

describe("generateTags", () => {
  it("passes the post and existing tags to Workers AI", async () => {
    let sent = "";
    const context = contextWithAi(async (_model, inputs) => {
      sent = JSON.stringify(inputs);
      return chatReply('{"tags":["Rust","WebAssembly"]}');
    });
    const result = await generateTags(
      context,
      { title: "用 Rust 写 WASM", summary: "摘要", content: "正文内容" },
      ["Rust", "旅行"],
    );
    expect(result).toEqual({
      data: { tags: ["Rust", "WebAssembly"] },
      error: null,
    });
    expect(sent).toContain("Rust");
    expect(sent).toContain("用 Rust 写 WASM");
    expect(sent).toContain("正文内容");
  });

  it("truncates a long body before sending it", async () => {
    let sent = "";
    const context = contextWithAi(async (_model, inputs) => {
      sent = JSON.stringify(inputs);
      return chatReply('{"tags":["长文"]}');
    });
    await generateTags(context, { title: "t", content: "x".repeat(9000) });
    expect(sent).not.toContain("x".repeat(8001));
  });

  it("fails when the model returns no usable tags", async () => {
    const context = contextWithAi(async () => chatReply('{"tags":[]}'));
    expect(await generateTags(context, { title: "t" })).toEqual({
      data: null,
      error: { reason: "AI_GENERATION_FAILED" },
    });
  });
});

describe("generateCategory", () => {
  it("passes the post and existing categories to Workers AI", async () => {
    let sent = "";
    const context = contextWithAi(async (_model, inputs) => {
      sent = JSON.stringify(inputs);
      return chatReply('{"category":"前端开发"}');
    });
    const result = await generateCategory(
      context,
      { title: "React 状态管理", summary: "摘要", content: "正文内容" },
      ["前端开发", "旅行"],
    );
    expect(result).toEqual({
      data: { category: "前端开发" },
      error: null,
    });
    expect(sent).toContain("前端开发");
    expect(sent).toContain("React 状态管理");
    expect(sent).toContain("正文内容");
  });

  it("fails when the model returns no usable category", async () => {
    const context = contextWithAi(async () => chatReply('{"category":""}'));
    expect(await generateCategory(context, { title: "t" }, [])).toEqual({
      data: null,
      error: { reason: "AI_GENERATION_FAILED" },
    });
  });
});

describe("parseCategoryName", () => {
  it("reads JSON and plain-text forms", () => {
    expect(parseCategoryName('{"category":"生活随笔"}')).toBe("生活随笔");
    expect(parseCategoryName('```json\n{"category":"技术"}\n```')).toBe("技术");
    expect(parseCategoryName("分类：旅行")).toBe("旅行");
    expect(parseCategoryName("读书")).toBe("读书");
  });

  it("strips control characters and limits length", () => {
    expect(
      parseCategoryName(`{"category":"  ${"长".repeat(60)}  "}`),
    ).toHaveLength(50);
    expect(parseCategoryName('{"category":"\\u0000"}')).toBeNull();
  });
});

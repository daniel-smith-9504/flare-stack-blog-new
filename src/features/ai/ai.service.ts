import { err, ok, type Result } from "@/lib/errors";
import {
  hasControlCharacter,
  withoutControlCharacters,
} from "@/lib/unicode-text";
import {
  AI_CATEGORY_INPUT_MAX_CHARS,
  AI_SUMMARY_INPUT_MAX_CHARS,
  AI_TAGS_INPUT_MAX_CHARS,
} from "./ai.constants";

/** The Workers AI text model the editor's helpers use. */
const TEXT_MODEL = "@cf/zai-org/glm-4.7-flash" as const;

const SUMMARY_MAX_CHARS = 300;
const TAGS_MAX_COUNT = 3;
const TAG_NAME_MAX_CHARS = 50;
const CATEGORY_NAME_MAX_CHARS = 50;

export type AiErrorReason = "AI_NOT_CONFIGURED" | "AI_GENERATION_FAILED";

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

/** Workers AI returns OpenAI-style chat completions for this model. */
async function runChat(
  context: BaseContext,
  messages: Array<ChatMessage>,
  temperature: number,
  maxTokens: number,
): Promise<Result<string, { reason: AiErrorReason }>> {
  const ai = context.env?.AI;
  if (!ai) {
    return err({ reason: "AI_NOT_CONFIGURED" });
  }
  try {
    const result = await ai.run(TEXT_MODEL, {
      messages,
      temperature,
      max_tokens: maxTokens,
      // GLM 4.7 Flash reasons by default; a summary or tag list does not need it.
      chat_template_kwargs: { enable_thinking: false },
    });
    const text = readGeneratedText(result);
    if (!text) {
      console.error(
        JSON.stringify({
          message: "Workers AI returned no text",
          model: TEXT_MODEL,
        }),
      );
      return err({ reason: "AI_GENERATION_FAILED" });
    }
    return ok(text);
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "Workers AI request failed",
        model: TEXT_MODEL,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return err({ reason: "AI_GENERATION_FAILED" });
  }
}

/** Reads the assistant's text from the shapes Workers AI text models return. */
export function readGeneratedText(result: unknown): string {
  if (typeof result === "string") return result;
  if (!result || typeof result !== "object") return "";
  const record = result as Record<string, unknown>;
  if (typeof record.response === "string") return record.response;
  if (Array.isArray(record.choices)) {
    for (const choice of record.choices) {
      if (!choice || typeof choice !== "object") continue;
      const entry = choice as Record<string, unknown>;
      const message = entry.message;
      if (message && typeof message === "object") {
        const content = (message as Record<string, unknown>).content;
        if (typeof content === "string" && content.trim()) return content;
        if (Array.isArray(content)) {
          const joined = content
            .map((part) => {
              if (typeof part === "string") return part;
              if (part && typeof part === "object") {
                const text = (part as Record<string, unknown>).text;
                if (typeof text === "string") return text;
              }
              return "";
            })
            .join("");
          if (joined.trim()) return joined;
        }
      }
      if (typeof entry.text === "string" && entry.text.trim())
        return entry.text;
    }
  }
  if (typeof record.output_text === "string") return record.output_text;
  return "";
}

const SUMMARY_SYSTEM_PROMPT = `你是一个专业的中文摘要生成助手。
请遵循以下规则：
1. **语言限制**：无论原文是什么语言，必须且只能输出**简体中文**。
2. **长度限制**：控制在 200 字以内。
3. **内容要求**：直接输出摘要内容，不要包含"摘要："、"本文讲了"等废话，保留核心观点。`;

/**
 * Summarises a post's plain text in Simplified Chinese, at most about 200
 * characters.
 */
export async function summarizeText(
  context: BaseContext,
  text: string,
): Promise<Result<{ summary: string }, { reason: AiErrorReason }>> {
  const input = text.trim().slice(0, AI_SUMMARY_INPUT_MAX_CHARS);
  if (!input) return err({ reason: "AI_GENERATION_FAILED" });

  const generated = await runChat(
    context,
    [
      { role: "system", content: SUMMARY_SYSTEM_PROMPT },
      { role: "user", content: input },
    ],
    0.3,
    512,
  );
  if (generated.error) return generated;

  const summary = cleanSummary(generated.data);
  if (!summary) return err({ reason: "AI_GENERATION_FAILED" });
  return ok({ summary });
}

/** Trims labels, code fences and control characters from the model's summary. */
export function cleanSummary(raw: string): string {
  let text = withoutControlCharacters(raw.trim());
  const fenced = /^```[a-z]*\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fenced) text = fenced[1].trim();
  text = text
    .replace(/^(?:摘要|总结|概要|简介|summary)\s*[:：]\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length >= 2 && /^["“'‘]/.test(text) && /["”'’]$/.test(text)) {
    text = text.slice(1, -1).trim();
  }
  if (text.length > SUMMARY_MAX_CHARS) {
    text = `${text.slice(0, SUMMARY_MAX_CHARS - 1).trimEnd()}…`;
  }
  return text;
}

const TAGS_SYSTEM_PROMPT = `你是一个**严格的**内容分类专家。请先独立思考文章内容，提取 1-3 个最合适的标签。

### 核心原则 (必须严格遵守)
1. **证据原则**：每一个选出的标签，必须能在文章中找到明确的讨论内容。如果只是文中顺口提了一句（例如作为背景提及），**不准**作为标签。
2. **禁止过度联想**：不要因为文章属于某个大类（如“编程”），就强行套用热门标签（如 "Java"、"Python"），除非文中真的在讲它们。
3. **宁缺毋滥**：如果文章很短或内容模糊，生成 1-2 个最准的即可，不要凑数。
4. **语言一致**：标签使用与文章标题相同的语言。

### 输出格式
只输出一个 JSON 对象，不要解释、不要 Markdown 代码块：
{"tags":["标签1","标签2"]}`;

const TAG_MATCH_SYSTEM_PROMPT = `你是标签匹配助手。给定“候选标签”和“已有标签列表”，判断每个候选标签是否与某个已有标签表达相同或非常接近的主题：
- 近义词、同义表达、常见简称与全称、中英文对应、单复数差异，以及核心含义一致只是修饰词略有不同，都算可以匹配。
- 只是相关但主题范围不同（例如“前端”和“编程”）不算匹配。
- 能匹配时，existing 必须原样使用已有标签列表里的名称，不能改写或加标点。
- 每个候选标签都要输出一项；没有合适的已有标签时，existing 填 null。

只输出一个 JSON 对象，不要解释、不要 Markdown 代码块：
{"matches":[{"candidate":"候选标签","existing":"已有标签名"},{"candidate":"另一个候选","existing":null}]}`;

const nameKey = (name: string) => name.normalize("NFKC").trim().toLowerCase();

/**
 * Suggests 1-3 tags for a post: first generates candidates from the content
 * alone, then matches them semantically against existing tags. A candidate
 * that means the same as an existing tag takes that tag's exact name;
 * unmatched candidates are kept as new tag names.
 */
export async function generateTags(
  context: BaseContext,
  content: {
    title: string;
    summary?: string;
    content?: string;
  },
  existingTags: Array<string> = [],
): Promise<Result<{ tags: Array<string> }, { reason: AiErrorReason }>> {
  const generated = await runChat(
    context,
    [
      { role: "system", content: TAGS_SYSTEM_PROMPT },
      {
        role: "user",
        content: `### 待分析文章:
文章标题：${content.title}
文章摘要：${content.summary || "无"}
文章内容预览：
${content.content ? content.content.slice(0, AI_TAGS_INPUT_MAX_CHARS) : "无"}`,
      },
    ],
    0,
    256,
  );
  if (generated.error) return generated;

  const candidates = parseTags(generated.data);
  if (candidates.length === 0) return err({ reason: "AI_GENERATION_FAILED" });

  if (existingTags.length === 0) return ok({ tags: candidates });

  const matched = await runChat(
    context,
    [
      { role: "system", content: TAG_MATCH_SYSTEM_PROMPT },
      {
        role: "user",
        content: `### 候选标签
${JSON.stringify(candidates)}

### 已有标签列表
${JSON.stringify(existingTags)}`,
      },
    ],
    0,
    256,
  );
  if (matched.error) return matched;

  const existingByName = new Map(
    existingTags.map((name) => [nameKey(name), name]),
  );
  const replacements = parseTagMatches(matched.data);
  const seen = new Set<string>();
  const tags: Array<string> = [];
  for (const candidate of candidates) {
    const replacement = replacements.get(nameKey(candidate));
    const canonical = replacement
      ? existingByName.get(nameKey(replacement))
      : undefined;
    const name = canonical ?? candidate;
    const key = nameKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(name);
  }
  return ok({ tags: tags.slice(0, TAGS_MAX_COUNT) });
}

function parseTagMatches(raw: string): Map<string, string> {
  const result = new Map<string, string>();
  const parsed = parseJsonFromText(raw);
  if (!parsed || typeof parsed !== "object") return result;
  const record = parsed as Record<string, unknown>;
  if (!Array.isArray(record.matches)) return result;
  for (const item of record.matches) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const candidate = entry.candidate;
    const existing = entry.existing;
    if (typeof candidate !== "string" || typeof existing !== "string") {
      continue;
    }
    if (!candidate.trim() || !existing.trim()) continue;
    result.set(nameKey(candidate), existing);
  }
  return result;
}

const CATEGORY_SYSTEM_PROMPT = `你是一个文章分类专家。请先独立思考文章内容，为文章提出最合适的一个分类。

### 规则
1. **分类名**：给出一个简短分类名（2-8 个字），使用与文章标题相同的语言，概括文章的主要领域，避免过于宽泛或过于细碎。
2. **分类数量**：只给出一个最合适的分类。

### 输出格式
只输出一个 JSON 对象，不要解释、不要 Markdown 代码块：
{"category":"分类名"}`;

const CATEGORY_MATCH_SYSTEM_PROMPT = `你是分类匹配助手。给定一个“候选分类”和“已有分类列表”，判断候选分类是否与某个已有分类表达相同或非常接近的主题：
- 近义词、同义表达、常见简称与全称、中英文对应、单复数差异，以及核心主题一致只是“类/学/开发”等修饰略有不同，都算可以匹配。
- 只是相关但主题范围不同（例如“前端开发”和“编程”）不算匹配。
- 能匹配时，必须原样使用已有分类列表里的名称，不能改写或加标点。
- 没有合适匹配时，match 填 null。

只输出一个 JSON 对象，不要解释、不要 Markdown 代码块：
{"match":"已有分类名"} 或 {"match":null}`;

/**
 * Suggests one category for a post: first asks the model for its own category
 * from the content alone, then matches it semantically against existing
 * categories. A match keeps the existing category's exact name; otherwise the
 * generated name is returned so the caller can create it.
 */
export async function generateCategory(
  context: BaseContext,
  content: {
    title: string;
    summary?: string;
    content?: string;
  },
  existingCategories: Array<string> = [],
): Promise<Result<{ category: string }, { reason: AiErrorReason }>> {
  const title = content.title.trim();
  const body = content.content?.trim() ?? "";
  if (!title && !body) return err({ reason: "AI_GENERATION_FAILED" });

  const generated = await runChat(
    context,
    [
      { role: "system", content: CATEGORY_SYSTEM_PROMPT },
      {
        role: "user",
        content: `### 待分类文章:
文章标题：${title}
文章摘要：${content.summary || "无"}
文章内容预览：
${body ? body.slice(0, AI_CATEGORY_INPUT_MAX_CHARS) : "无"}`,
      },
    ],
    0,
    128,
  );
  if (generated.error) return generated;

  const candidate = parseCategoryName(generated.data);
  if (!candidate) return err({ reason: "AI_GENERATION_FAILED" });

  if (existingCategories.length === 0) return ok({ category: candidate });

  const matched = await runChat(
    context,
    [
      { role: "system", content: CATEGORY_MATCH_SYSTEM_PROMPT },
      {
        role: "user",
        content: `### 候选分类
${JSON.stringify(candidate)}

### 已有分类列表
${JSON.stringify(existingCategories)}`,
      },
    ],
    0,
    128,
  );
  if (matched.error) return matched;

  const matchedName = parseCategoryMatch(matched.data);
  const existingByName = new Map(
    existingCategories.map((name) => [nameKey(name), name]),
  );
  const canonical = matchedName
    ? existingByName.get(nameKey(matchedName))
    : undefined;
  return ok({ category: canonical ?? candidate });
}

function parseCategoryMatch(raw: string): string | null {
  const parsed = parseJsonFromText(raw);
  let candidate: unknown = null;
  if (typeof parsed === "string") {
    candidate = parsed;
  } else if (parsed && typeof parsed === "object") {
    const record = parsed as Record<string, unknown>;
    candidate = record.match ?? record.existing ?? record.category ?? null;
  }
  if (typeof candidate !== "string") return null;
  const name = withoutControlCharacters(candidate.trim())
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .trim();
  if (!name || hasControlCharacter(name, { emoji: true })) return null;
  return name;
}

/** Pulls one usable category name out of the model's reply. */
export function parseCategoryName(raw: string): string | null {
  const parsed = parseJsonFromText(raw);
  let candidate: unknown = null;
  if (Array.isArray(parsed)) {
    candidate = parsed[0] ?? null;
  } else if (typeof parsed === "string") {
    candidate = parsed;
  } else if (parsed && typeof parsed === "object") {
    const record = parsed as Record<string, unknown>;
    candidate = record.category ?? record.name ?? record["分类"] ?? null;
  } else {
    candidate =
      raw
        .replace(/```[a-z]*/gi, "")
        .split("\n")
        .map((line) => line.trim())
        .find(Boolean) ?? null;
  }
  if (typeof candidate !== "string") return null;

  let name = withoutControlCharacters(candidate.trim())
    .replace(/^#+\s*/, "")
    .replace(/^(?:分类|category)\s*[:：]\s*/i, "")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .trim();
  if (!name) return null;
  if (name.length > CATEGORY_NAME_MAX_CHARS) {
    name = name.slice(0, CATEGORY_NAME_MAX_CHARS).trim();
  }
  if (!name || hasControlCharacter(name, { emoji: true })) return null;
  return name;
}

/** Pulls the tag names out of the model's reply, keeping only usable names. */
export function parseTags(raw: string): Array<string> {
  const parsed = parseJsonFromText(raw);
  let candidates: Array<unknown> = [];
  if (Array.isArray(parsed)) {
    candidates = parsed;
  } else if (parsed && typeof parsed === "object") {
    const tags = (parsed as Record<string, unknown>).tags;
    if (Array.isArray(tags)) candidates = tags;
  } else {
    // A bare list (one per line or comma separated) still gives usable names.
    candidates = raw
      .replace(/```[a-z]*/gi, "")
      .split(/[\n,，、]/)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  const seen = new Set<string>();
  const tags: Array<string> = [];
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const name = candidate
      .trim()
      .replace(/^#+\s*/, "")
      .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
      .trim();
    if (
      !name ||
      name.length > TAG_NAME_MAX_CHARS ||
      hasControlCharacter(name, { emoji: true })
    ) {
      continue;
    }
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(name);
    if (tags.length >= TAGS_MAX_COUNT) break;
  }
  return tags;
}

function parseJsonFromText(raw: string): unknown {
  const text = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidates = [fenced?.[1]?.trim(), text].filter(
    (value): value is string => Boolean(value),
  );

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      // Try the outermost object or array inside prose.
    }
    const objectStart = candidate.indexOf("{");
    const objectEnd = candidate.lastIndexOf("}");
    if (objectStart >= 0 && objectEnd > objectStart) {
      try {
        return JSON.parse(
          candidate.slice(objectStart, objectEnd + 1),
        ) as unknown;
      } catch {
        // Fall through to an array.
      }
    }
    const arrayStart = candidate.indexOf("[");
    const arrayEnd = candidate.lastIndexOf("]");
    if (arrayStart >= 0 && arrayEnd > arrayStart) {
      try {
        return JSON.parse(candidate.slice(arrayStart, arrayEnd + 1)) as unknown;
      } catch {
        // Not JSON.
      }
    }
  }
  return null;
}

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findPostById: vi.fn(),
  getAllTags: vi.fn(),
  createTag: vi.fn(),
  setPostTags: vi.fn(),
  getAllCategoriesWithCount: vi.fn(),
  createCategory: vi.fn(),
  updatePost: vi.fn(),
  publishPost: vi.fn(),
  summarizeText: vi.fn(),
  generateTags: vi.fn(),
  generateCategory: vi.fn(),
}));

vi.mock("@/features/posts/data/posts.data", () => ({
  findPostById: mocks.findPostById,
}));
vi.mock("@/features/tags/data/tags.data", () => ({
  getAllTags: mocks.getAllTags,
}));
vi.mock("@/features/tags/tags.service", () => ({
  createTag: mocks.createTag,
  setPostTags: mocks.setPostTags,
}));
vi.mock("@/features/categories/data/categories.data", () => ({
  getAllCategoriesWithCount: mocks.getAllCategoriesWithCount,
}));
vi.mock("@/features/categories/categories.service", () => ({
  createCategory: mocks.createCategory,
}));
vi.mock("@/features/posts/services/posts.service", () => ({
  updatePost: mocks.updatePost,
  publishPost: mocks.publishPost,
}));
vi.mock("@/features/posts/utils/normalize-content", () => ({
  normalizePostContent: (value: unknown) => value,
}));
vi.mock("@/features/posts/utils/content", () => ({
  convertToPlainText: () => "这是正文内容。",
}));
vi.mock("@/lib/db/schema", () => ({
  PostsTable: {
    id: "id",
    title: "title",
    summary: "summary",
    categoryId: "categoryId",
  },
  PostTagsTable: { postId: "postId" },
}));
vi.mock("./ai.service", () => ({
  summarizeText: mocks.summarizeText,
  generateTags: mocks.generateTags,
  generateCategory: mocks.generateCategory,
}));

import * as AiBatchService from "./ai-batch.service";

const context = {} as Parameters<typeof AiBatchService.enrichPost>[0];

function post(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    title: "测试文章",
    summary: "旧摘要",
    contentJson: { type: "doc", content: [] },
    status: "draft",
    categoryId: 3,
    saveToken: "token-1",
    tags: [{ id: 5, name: "前端", createdAt: new Date() }],
    ...overrides,
  };
}

const baseResult = {
  id: 1,
  title: "测试文章",
  published: false,
  publishFailed: false,
};

describe("AiBatchService.enrichPost", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAllTags.mockResolvedValue([
      { id: 5, name: "前端", createdAt: new Date() },
    ]);
    mocks.createTag.mockResolvedValue({
      data: { id: 9, name: "AI", createdAt: new Date() },
    });
    mocks.getAllCategoriesWithCount.mockResolvedValue([
      { id: 3, name: "技术", postCount: 1 },
    ]);
    mocks.createCategory.mockResolvedValue({
      data: { id: 7, name: "新分类" },
    });
    mocks.setPostTags.mockResolvedValue({ data: { saveToken: "token-2" } });
    mocks.updatePost.mockResolvedValue({
      data: { saveToken: "token-2" },
    });
    mocks.publishPost.mockResolvedValue({
      data: { success: true, saveToken: "token-2" },
    });
    mocks.summarizeText.mockResolvedValue({ data: { summary: "新摘要" } });
    mocks.generateTags.mockResolvedValue({ data: { tags: ["AI"] } });
    mocks.generateCategory.mockResolvedValue({ data: { category: "技术" } });
  });

  it("leaves existing summary, tags and category alone when overwriting is off", async () => {
    mocks.findPostById.mockResolvedValue(post());
    const result = await AiBatchService.enrichPost(context, {
      id: 1,
      regenerateSummary: false,
      regenerateTags: false,
      regenerateCategory: false,
    });
    expect(result.data).toEqual({
      ...baseResult,
      summaryUpdated: false,
      tagsUpdated: false,
      categoryUpdated: false,
    });
    expect(mocks.summarizeText).not.toHaveBeenCalled();
    expect(mocks.generateTags).not.toHaveBeenCalled();
    expect(mocks.generateCategory).not.toHaveBeenCalled();
    expect(mocks.updatePost).not.toHaveBeenCalled();
    expect(mocks.setPostTags).not.toHaveBeenCalled();
  });

  it("fills a missing summary and tags and reuses matching existing tags", async () => {
    mocks.findPostById.mockResolvedValue(
      post({ summary: null, tags: [], categoryId: 3 }),
    );
    mocks.generateTags.mockResolvedValue({ data: { tags: ["前端", "AI"] } });
    const result = await AiBatchService.enrichPost(context, {
      id: 1,
      regenerateSummary: false,
      regenerateTags: false,
      regenerateCategory: false,
    });
    expect(mocks.summarizeText).toHaveBeenCalledWith(context, "这是正文内容。");
    expect(mocks.generateTags).toHaveBeenCalledWith(
      context,
      expect.objectContaining({ title: "测试文章", summary: "新摘要" }),
      ["前端"],
    );
    expect(mocks.createTag).toHaveBeenCalledWith(context, { name: "AI" });
    expect(mocks.updatePost).toHaveBeenCalledWith(
      context,
      expect.objectContaining({ data: { summary: "新摘要" } }),
    );
    expect(mocks.setPostTags).toHaveBeenCalledWith(context, {
      postId: 1,
      tagIds: [5, 9],
      saveToken: "token-2",
    });
    expect(result.data).toEqual({
      ...baseResult,
      summaryUpdated: true,
      tagsUpdated: true,
      categoryUpdated: false,
    });
  });

  it("fills a missing category by reusing an existing one", async () => {
    mocks.findPostById.mockResolvedValue(
      post({ categoryId: null, summary: "旧摘要" }),
    );
    const result = await AiBatchService.enrichPost(context, {
      id: 1,
      regenerateSummary: false,
      regenerateTags: false,
      regenerateCategory: false,
    });
    expect(mocks.generateCategory).toHaveBeenCalledWith(
      context,
      expect.objectContaining({ title: "测试文章", summary: "旧摘要" }),
      ["技术"],
    );
    expect(mocks.createCategory).not.toHaveBeenCalled();
    expect(mocks.updatePost).toHaveBeenCalledWith(
      context,
      expect.objectContaining({ data: { categoryId: 3 } }),
    );
    expect(result.data).toEqual({
      ...baseResult,
      summaryUpdated: false,
      tagsUpdated: false,
      categoryUpdated: true,
    });
  });

  it("creates a new category when no existing category fits", async () => {
    mocks.findPostById.mockResolvedValue(
      post({ categoryId: null, summary: "旧摘要" }),
    );
    mocks.generateCategory.mockResolvedValue({
      data: { category: "新分类" },
    });
    const result = await AiBatchService.enrichPost(context, {
      id: 1,
      regenerateSummary: false,
      regenerateTags: false,
      regenerateCategory: false,
    });
    expect(mocks.createCategory).toHaveBeenCalledWith(context, {
      name: "新分类",
    });
    expect(mocks.updatePost).toHaveBeenCalledWith(
      context,
      expect.objectContaining({ data: { categoryId: 7 } }),
    );
    expect(result.data).toMatchObject({ categoryUpdated: true });
  });

  it("can regenerate only the category", async () => {
    mocks.findPostById.mockResolvedValue(post());
    mocks.generateCategory.mockResolvedValue({ data: { category: "技术" } });
    const result = await AiBatchService.enrichPost(context, {
      id: 1,
      regenerateSummary: false,
      regenerateTags: false,
      regenerateCategory: true,
    });
    expect(mocks.summarizeText).not.toHaveBeenCalled();
    expect(mocks.generateTags).not.toHaveBeenCalled();
    expect(mocks.generateCategory).toHaveBeenCalled();
    expect(mocks.updatePost).toHaveBeenCalledWith(
      context,
      expect.objectContaining({ data: { categoryId: 3 } }),
    );
    expect(result.data).toMatchObject({
      summaryUpdated: false,
      tagsUpdated: false,
      categoryUpdated: true,
    });
  });

  it("overwrites existing summary and tags when regeneration is on", async () => {
    mocks.findPostById.mockResolvedValue(post());
    const result = await AiBatchService.enrichPost(context, {
      id: 1,
      regenerateSummary: true,
      regenerateTags: true,
      regenerateCategory: false,
    });
    expect(mocks.summarizeText).toHaveBeenCalled();
    expect(mocks.updatePost).toHaveBeenCalledWith(
      context,
      expect.objectContaining({ data: { summary: "新摘要" } }),
    );
    expect(mocks.setPostTags).toHaveBeenCalledWith(context, {
      postId: 1,
      tagIds: [9],
      saveToken: "token-2",
    });
    expect(result.data).toEqual({
      ...baseResult,
      summaryUpdated: true,
      tagsUpdated: true,
      categoryUpdated: false,
    });
  });

  it("returns the AI error and saves nothing when generation fails", async () => {
    mocks.findPostById.mockResolvedValue(post({ summary: null }));
    mocks.summarizeText.mockResolvedValue({
      error: { reason: "AI_GENERATION_FAILED" },
    });
    const result = await AiBatchService.enrichPost(context, {
      id: 1,
      regenerateSummary: false,
      regenerateTags: false,
      regenerateCategory: false,
    });
    expect(result.error).toEqual({ reason: "AI_GENERATION_FAILED" });
    expect(mocks.updatePost).not.toHaveBeenCalled();
    expect(mocks.setPostTags).not.toHaveBeenCalled();
  });

  it("republishes a live post automatically after updating it", async () => {
    mocks.findPostById.mockResolvedValue(
      post({ status: "published", saveToken: "token-1" }),
    );
    const result = await AiBatchService.enrichPost(context, {
      id: 1,
      regenerateSummary: true,
      regenerateTags: true,
      regenerateCategory: false,
    });
    expect(result.data).toMatchObject({
      summaryUpdated: true,
      tagsUpdated: true,
      published: true,
      publishFailed: false,
    });
    expect(mocks.publishPost).toHaveBeenCalledWith(context, {
      id: 1,
      saveToken: "token-2",
    });
  });

  it("reports a publish failure without losing the saved changes", async () => {
    mocks.findPostById.mockResolvedValue(post({ status: "published" }));
    mocks.publishPost.mockResolvedValue({
      error: { reason: "PUBLISHED_AT_IN_FUTURE" },
    });
    const result = await AiBatchService.enrichPost(context, {
      id: 1,
      regenerateSummary: true,
      regenerateTags: false,
      regenerateCategory: false,
    });
    expect(result.data).toMatchObject({
      summaryUpdated: true,
      published: false,
      publishFailed: true,
    });
  });

  it("returns POST_NOT_FOUND for a missing post", async () => {
    mocks.findPostById.mockResolvedValue(null);
    const result = await AiBatchService.enrichPost(context, {
      id: 99,
      regenerateSummary: true,
      regenerateTags: true,
      regenerateCategory: true,
    });
    expect(result.error).toEqual({ reason: "POST_NOT_FOUND" });
  });
});

import { describe, expect, it } from "vitest";
import { selectAiBatchTargets } from "./selection";

const complete = {
  id: 1,
  hasSummary: true,
  hasTags: true,
  hasCategory: true,
};
const missingTags = {
  id: 2,
  hasSummary: true,
  hasTags: false,
  hasCategory: true,
};
const missingSummary = {
  id: 3,
  hasSummary: false,
  hasTags: true,
  hasCategory: true,
};
const missingCategory = {
  id: 4,
  hasSummary: true,
  hasTags: true,
  hasCategory: false,
};
const missingBoth = {
  id: 5,
  hasSummary: false,
  hasTags: false,
  hasCategory: false,
};
const posts = [
  complete,
  missingTags,
  missingSummary,
  missingCategory,
  missingBoth,
];

describe("selectAiBatchTargets", () => {
  it("processes nothing when overwriting is off and every field exists", () => {
    expect(selectAiBatchTargets([complete], false, false, false)).toEqual([]);
  });

  it("processes every complete post when only tags are regenerated", () => {
    expect(selectAiBatchTargets([complete], false, true, false)).toEqual([
      complete,
    ]);
    expect(selectAiBatchTargets(posts, false, true, false)).toEqual(posts);
  });

  it("processes every complete post when only categories are regenerated", () => {
    expect(selectAiBatchTargets([complete], false, false, true)).toEqual([
      complete,
    ]);
    expect(selectAiBatchTargets(posts, false, false, true)).toEqual(posts);
  });

  it("fills only missing fields when overwriting is off", () => {
    expect(selectAiBatchTargets(posts, false, false, false)).toEqual([
      missingTags,
      missingSummary,
      missingCategory,
      missingBoth,
    ]);
  });
});

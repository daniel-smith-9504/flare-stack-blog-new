import { describe, expect, it } from "vitest";
import { selectAiBatchTargets } from "./selection";

const complete = { id: 1, hasSummary: true, hasTags: true };
const missingTags = { id: 2, hasSummary: true, hasTags: false };
const missingSummary = { id: 3, hasSummary: false, hasTags: true };
const missingBoth = { id: 4, hasSummary: false, hasTags: false };
const posts = [complete, missingTags, missingSummary, missingBoth];

describe("selectAiBatchTargets", () => {
  it("processes nothing when overwriting is off and every field exists", () => {
    expect(selectAiBatchTargets([complete], false, false)).toEqual([]);
  });

  it("processes every complete post when only tags are regenerated", () => {
    expect(selectAiBatchTargets([complete], false, true)).toEqual([complete]);
    expect(selectAiBatchTargets(posts, false, true)).toEqual(posts);
  });

  it("processes every complete post when only summaries are regenerated", () => {
    expect(selectAiBatchTargets([complete], true, false)).toEqual([complete]);
    expect(selectAiBatchTargets(posts, true, false)).toEqual(posts);
  });

  it("fills only missing fields when overwriting is off", () => {
    expect(selectAiBatchTargets(posts, false, false)).toEqual([
      missingTags,
      missingSummary,
      missingBoth,
    ]);
  });
});

export interface AiBatchTargetLike {
  hasSummary: boolean;
  hasTags: boolean;
  hasCategory: boolean;
}

/**
 * Whether a post has anything to do: either the matching overwrite switch is
 * on, or the field it would fill is still missing. Summary and tags are
 * independent, so turning on only tags does not pull in summary regeneration
 * for posts that already have a summary.
 */
export function needsAiBatchGeneration(
  post: AiBatchTargetLike,
  regenerateSummary: boolean,
  regenerateTags: boolean,
  regenerateCategory: boolean,
) {
  return (
    regenerateSummary ||
    !post.hasSummary ||
    regenerateTags ||
    !post.hasTags ||
    regenerateCategory ||
    !post.hasCategory
  );
}

export function selectAiBatchTargets<T extends AiBatchTargetLike>(
  posts: ReadonlyArray<T>,
  regenerateSummary: boolean,
  regenerateTags: boolean,
  regenerateCategory: boolean,
): Array<T> {
  return posts.filter((post) =>
    needsAiBatchGeneration(
      post,
      regenerateSummary,
      regenerateTags,
      regenerateCategory,
    ),
  );
}

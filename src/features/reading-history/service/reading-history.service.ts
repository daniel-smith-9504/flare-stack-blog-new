import * as HistoryRepo from "@/features/reading-history/data/reading-history.data";
import type { ReadingHistory } from "@/features/reading-history/reading-history.schema";

const RECENT_LIMIT = 8;

/** The seconds SQLite returns for a timestamp column, as a Date. */
function dateOf(seconds: number) {
  return new Date(seconds * 1000);
}

export async function getReadingHistory(
  context: AuthContext,
): Promise<ReadingHistory> {
  const userId = context.session.user.id;
  const [posts, postTotal] = await Promise.all([
    HistoryRepo.listReadPosts(context.db, userId, RECENT_LIMIT),
    HistoryRepo.countReadPosts(context.db, userId),
  ]);

  return {
    summary: { posts: postTotal },
    posts: posts.map((post) => ({
      ...post,
      lastReadAt: dateOf(post.lastReadAt),
    })),
  };
}

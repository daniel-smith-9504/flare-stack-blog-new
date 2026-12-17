import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { PageViewsTable, PostsTable } from "@/lib/db/schema";

/** How the page-view collector names a signed-in visitor. */
export function visitorIdOf(userId: string) {
  return `user:${userId}`;
}

const readPostsFrom = (db: DB, visitorId: string) =>
  db
    .select({
      id: PostsTable.id,
      title: sql<string>`coalesce(json_extract(${PostsTable.publicSnapshotJson}, '$.title'), ${PostsTable.title})`,
      slug: sql<string>`coalesce(${PostsTable.publicSlug}, '')`,
      lastReadAt: sql<number>`max(${PageViewsTable.createdAt})`,
    })
    .from(PageViewsTable)
    .innerJoin(PostsTable, eq(PostsTable.publicSlug, PageViewsTable.postSlug))
    .where(
      and(
        eq(PageViewsTable.visitorId, visitorId),
        isNotNull(PageViewsTable.postSlug),
        eq(PostsTable.status, "published"),
        isNotNull(PostsTable.publicSlug),
      ),
    )
    .groupBy(PostsTable.id);

export async function listReadPosts(db: DB, userId: string, limit: number) {
  return readPostsFrom(db, visitorIdOf(userId))
    .orderBy(desc(sql`max(${PageViewsTable.createdAt})`))
    .limit(limit);
}

export async function countReadPosts(db: DB, userId: string) {
  const [row] = await db
    .select({ total: sql<number>`count(distinct ${PostsTable.id})` })
    .from(PageViewsTable)
    .innerJoin(PostsTable, eq(PostsTable.publicSlug, PageViewsTable.postSlug))
    .where(
      and(
        eq(PageViewsTable.visitorId, visitorIdOf(userId)),
        isNotNull(PageViewsTable.postSlug),
        eq(PostsTable.status, "published"),
        isNotNull(PostsTable.publicSlug),
      ),
    );
  return Number(row?.total ?? 0);
}

import { desc, eq } from "drizzle-orm";
import { AttachmentsTable } from "@/lib/db/schema";

export type Attachment = typeof AttachmentsTable.$inferSelect;

export async function insertAttachment(
  db: DB,
  data: typeof AttachmentsTable.$inferInsert,
): Promise<Attachment> {
  const [inserted] = await db.insert(AttachmentsTable).values(data).returning();
  return inserted;
}

export async function listAttachments(db: DB): Promise<Array<Attachment>> {
  return await db
    .select()
    .from(AttachmentsTable)
    .orderBy(desc(AttachmentsTable.createdAt), desc(AttachmentsTable.id));
}

export async function findAttachmentByKey(
  db: DB,
  key: string,
): Promise<Attachment | null> {
  const [attachment] = await db
    .select()
    .from(AttachmentsTable)
    .where(eq(AttachmentsTable.key, key))
    .limit(1);
  return attachment ?? null;
}

/** Deletes the archive's record. Returns the deleted row, or null when none had the key. */
export async function deleteAttachment(
  db: DB,
  key: string,
): Promise<Attachment | null> {
  const [deleted] = await db
    .delete(AttachmentsTable)
    .where(eq(AttachmentsTable.key, key))
    .returning();
  return deleted ?? null;
}

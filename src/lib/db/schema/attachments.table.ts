import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { createdAt, id } from "./helper";

export const AttachmentsTable = sqliteTable(
  "attachments",
  {
    id,
    key: text().notNull().unique(),
    url: text().notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeInBytes: integer("size_in_bytes").notNull(),
    createdAt,
  },
  (table) => [index("created_at_idx_attachments").on(table.createdAt)],
);

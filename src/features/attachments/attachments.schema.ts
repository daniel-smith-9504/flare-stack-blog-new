import { z } from "zod";
import type { AttachmentsTable } from "@/lib/db/schema";
import { coercedDate } from "@/lib/orpc/dates";
import type { Equal, Expect } from "@/lib/type-equal";

/**
 * The largest file one upload may carry. Cloudflare Workers caps a request
 * body at 100 MB on the Free and Pro plans (200 MB on Business, more on
 * Enterprise), and an attachment is sent as the raw request body, so 100 MB
 * is the largest a site on those plans can receive.
 */
export const MAX_ATTACHMENT_SIZE_BYTES = 100 * 1024 * 1024;
export const MAX_ATTACHMENT_SIZE_MB = MAX_ATTACHMENT_SIZE_BYTES / 1024 / 1024;

export const AttachmentSelectSchema = z.object({
  id: z.int(),
  key: z
    .string()
    .describe(
      "Identifies the file. It is the {key} of DELETE /admin/attachments/{key}, and the file is served at /files/{key}.",
    ),
  url: z
    .string()
    .describe(
      "Download address of the file, /files/{key}. Use it as the url of an attachment block in a post body.",
    ),
  fileName: z.string(),
  mimeType: z.string(),
  sizeInBytes: z.number().int(),
  createdAt: coercedDate,
});

/**
 * Fails to compile when a column of `attachments` is missing from the schema
 * or reads differently.
 */
export type AttachmentSelectMatchesTable = Expect<
  Equal<
    z.output<typeof AttachmentSelectSchema>,
    typeof AttachmentsTable.$inferSelect
  >
>;

export const AttachmentKeyInputSchema = z.strictObject({
  key: z.string(),
});

export const DeleteAttachmentResultSchema = z.object({
  success: z.boolean(),
});

export type Attachment = z.output<typeof AttachmentSelectSchema>;

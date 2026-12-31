import * as AttachmentRepo from "@/features/attachments/data/attachments.data";
import {
  contentDisposition,
  isAttachmentKey,
} from "@/features/attachments/attachments";
import { err, ok } from "@/lib/errors";

export interface UploadAttachmentInput {
  /** The raw request body, streamed into R2 with its length already checked. */
  body: ReadableStream;
  fileName: string;
  extension: string;
  mimeType: string;
  sizeInBytes: number;
}

function attachmentKey(extension: string) {
  return `attachments-${crypto.randomUUID()}${extension}`;
}

export async function upload(
  context: DbContext & { executionCtx: ExecutionContext },
  input: UploadAttachmentInput,
) {
  const key = attachmentKey(input.extension);
  const url = `/files/${key}`;

  try {
    await context.env.R2.put(key, input.body, {
      httpMetadata: { contentType: input.mimeType },
      customMetadata: { originalName: input.fileName },
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "attachment r2 upload failed",
        key,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return err({ reason: "ATTACHMENT_UPLOAD_FAILED" as const });
  }

  try {
    const attachment = await AttachmentRepo.insertAttachment(context.db, {
      key,
      url,
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeInBytes: input.sizeInBytes,
    });
    return ok(attachment);
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "attachment db insert failed, rolling back r2 upload",
        key,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    context.executionCtx.waitUntil(
      context.env.R2.delete(key).catch((rollbackError) =>
        console.error(
          JSON.stringify({
            message: "attachment r2 rollback delete failed",
            key,
            error:
              rollbackError instanceof Error
                ? rollbackError.message
                : String(rollbackError),
          }),
        ),
      ),
    );
    return err({ reason: "ATTACHMENT_RECORD_CREATE_FAILED" as const });
  }
}

export async function list(context: DbContext) {
  return await AttachmentRepo.listAttachments(context.db);
}

export async function remove(
  context: DbContext & { executionCtx: ExecutionContext },
  key: string,
) {
  const deleted = await AttachmentRepo.deleteAttachment(context.db, key.trim());
  if (!deleted) return err({ reason: "ATTACHMENT_NOT_FOUND" as const });

  context.executionCtx.waitUntil(
    context.env.R2.delete(deleted.key).catch((error) =>
      console.error(
        JSON.stringify({
          message: "attachment r2 delete failed",
          key: deleted.key,
          error: error instanceof Error ? error.message : String(error),
        }),
      ),
    ),
  );
  return ok({ success: true });
}

/**
 * Serves an uploaded file as a download. A key is served only while its
 * record exists, so this route cannot read other objects in the bucket and a
 * deleted attachment stops downloading at once.
 */
export async function handleFileRequest(
  context: DbContext & { env: Env },
  key: string,
) {
  if (!isAttachmentKey(key)) {
    return new Response("File not found", { status: 404 });
  }
  const attachment = await AttachmentRepo.findAttachmentByKey(context.db, key);
  if (!attachment) {
    return new Response("File not found", { status: 404 });
  }
  const object = await context.env.R2.get(attachment.key);
  if (!object) {
    return new Response("File not found", { status: 404 });
  }

  return new Response(object.body, {
    headers: {
      "Content-Type": attachment.mimeType,
      "Content-Length": String(object.size),
      "Content-Disposition": contentDisposition(attachment.fileName),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

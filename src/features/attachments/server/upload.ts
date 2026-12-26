import { ORPCError } from "@orpc/client";
import { cleanArchiveName } from "@/features/attachments/attachments";
import { MAX_ARCHIVE_SIZE_BYTES } from "@/features/attachments/attachments.schema";
import * as AttachmentService from "@/features/attachments/service/attachments.service";
import type { ApiContext } from "@/lib/orpc/context";

function errorResponse(
  status: number,
  code: string,
  message: string,
): Response {
  return Response.json(new ORPCError(code, { message }).toJSON(), { status });
}

async function isAdminRequest(context: ApiContext, request: Request) {
  try {
    const auth = await context.getAuth();
    const session = await auth.api.getSession({ headers: request.headers });
    return { session, admin: session?.user.role === "admin" };
  } catch {
    return { session: null, admin: false };
  }
}

/**
 * POST /api/attachments/upload?filename=… — stores an archive sent as the
 * raw request body in R2. The body is streamed straight to R2, not buffered,
 * so a file up to Cloudflare's 100 MB request body limit fits in the
 * Worker's memory. Only an Admin session may upload.
 */
export async function handleAttachmentUpload(
  context: ApiContext,
  request: Request,
): Promise<Response> {
  const { session, admin } = await isAdminRequest(context, request);
  if (!session) {
    return errorResponse(401, "UNAUTHORIZED", "Authentication is required.");
  }
  if (!admin) {
    return errorResponse(403, "FORBIDDEN", "Permission denied.");
  }

  const requestedName = new URL(request.url).searchParams.get("filename") ?? "";
  const archive = cleanArchiveName(requestedName);
  if (!archive) {
    return errorResponse(
      400,
      "BAD_REQUEST",
      "filename must name a ZIP or other archive file.",
    );
  }

  const declared = request.headers.get("content-length");
  const sizeInBytes = Number(declared);
  if (declared === null || !Number.isSafeInteger(sizeInBytes)) {
    return errorResponse(
      411,
      "LENGTH_REQUIRED",
      "Content-Length is required for an archive upload.",
    );
  }
  if (sizeInBytes <= 0) {
    return errorResponse(400, "BAD_REQUEST", "The archive is empty.");
  }
  if (sizeInBytes > MAX_ARCHIVE_SIZE_BYTES) {
    return errorResponse(
      413,
      "PAYLOAD_TOO_LARGE",
      "The archive is larger than 100 MB.",
    );
  }
  if (!request.body) {
    return errorResponse(400, "BAD_REQUEST", "The archive is empty.");
  }

  const result = await AttachmentService.upload(
    { ...context, executionCtx: context.executionCtx },
    {
      body: request.body,
      fileName: archive.fileName,
      extension: archive.extension,
      mimeType: archive.mimeType,
      sizeInBytes,
    },
  );

  if (result.error) {
    return errorResponse(
      500,
      "ATTACHMENT_UPLOAD_FAILED",
      "Could not store the archive.",
    );
  }

  return Response.json(result.data);
}

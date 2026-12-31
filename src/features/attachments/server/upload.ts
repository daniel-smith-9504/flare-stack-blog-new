import { ORPCError } from "@orpc/client";
import { cleanFileName } from "@/features/attachments/attachments";
import { MAX_ATTACHMENT_SIZE_BYTES } from "@/features/attachments/attachments.schema";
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
 * POST /api/attachments/upload?filename=… — stores any file sent as the raw
 * request body in R2. The body is streamed straight to R2, not buffered, so
 * a file up to Cloudflare's 100 MB request body limit fits in the Worker's
 * memory. Only an Admin session may upload.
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
  const file = cleanFileName(requestedName);
  if (!file) {
    return errorResponse(400, "BAD_REQUEST", "filename is required.");
  }

  const declared = request.headers.get("content-length");
  const sizeInBytes = Number(declared);
  if (declared === null || !Number.isSafeInteger(sizeInBytes)) {
    return errorResponse(
      411,
      "LENGTH_REQUIRED",
      "Content-Length is required for a file upload.",
    );
  }
  if (sizeInBytes <= 0) {
    return errorResponse(400, "BAD_REQUEST", "The file is empty.");
  }
  if (sizeInBytes > MAX_ATTACHMENT_SIZE_BYTES) {
    return errorResponse(
      413,
      "PAYLOAD_TOO_LARGE",
      "The file is larger than 100 MB.",
    );
  }
  if (!request.body) {
    return errorResponse(400, "BAD_REQUEST", "The file is empty.");
  }

  const declaredType = (request.headers.get("content-type") ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const mimeType =
    /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$/.test(
      declaredType,
    )
      ? declaredType
      : "application/octet-stream";

  const result = await AttachmentService.upload(
    { ...context, executionCtx: context.executionCtx },
    {
      body: request.body,
      fileName: file.fileName,
      extension: file.extension,
      mimeType,
      sizeInBytes,
    },
  );

  if (result.error) {
    return errorResponse(
      500,
      "ATTACHMENT_UPLOAD_FAILED",
      "Could not store the file.",
    );
  }

  return Response.json(result.data);
}

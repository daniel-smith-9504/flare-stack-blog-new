import { MAX_ATTACHMENT_SIZE_MB } from "@/features/attachments/attachments.schema";
import {
  AttachmentUploadError,
  type AttachmentRejection,
} from "@/features/attachments/upload";
import { m } from "@/paraglide/messages";

/** Why a picked file was refused before uploading. */
export function attachmentRejectionMessage(rejection: AttachmentRejection) {
  switch (rejection) {
    case "too_large":
      return m.attachments_error_too_large({
        maxSizeMb: MAX_ATTACHMENT_SIZE_MB,
      });
    case "empty":
      return m.attachments_error_empty();
  }
}

/** Why an upload request failed, in the reader's language. */
export function attachmentUploadErrorMessage(error: unknown) {
  if (error instanceof AttachmentUploadError) {
    if (error.status === 413)
      return m.attachments_error_too_large({
        maxSizeMb: MAX_ATTACHMENT_SIZE_MB,
      });
    if (error.status === 400) return m.attachments_error_invalid();
    if (error.status === 401 || error.status === 403)
      return m.attachments_error_unauthorized();
  }
  return m.attachments_error_failed();
}

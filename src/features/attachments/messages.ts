import { MAX_ARCHIVE_SIZE_MB } from "@/features/attachments/attachments.schema";
import {
  ArchiveUploadError,
  type ArchiveRejection,
} from "@/features/attachments/upload";
import { m } from "@/paraglide/messages";

/** Why a picked file was refused before uploading. */
export function archiveRejectionMessage(rejection: ArchiveRejection) {
  switch (rejection) {
    case "type":
      return m.attachments_error_invalid();
    case "too_large":
      return m.attachments_error_too_large({ maxSizeMb: MAX_ARCHIVE_SIZE_MB });
    case "empty":
      return m.attachments_error_empty();
  }
}

/** Why an upload request failed, in the reader's language. */
export function archiveUploadErrorMessage(error: unknown) {
  if (error instanceof ArchiveUploadError) {
    if (error.status === 413)
      return m.attachments_error_too_large({ maxSizeMb: MAX_ARCHIVE_SIZE_MB });
    if (error.status === 400) return m.attachments_error_invalid();
    if (error.status === 401 || error.status === 403)
      return m.attachments_error_unauthorized();
  }
  return m.attachments_error_failed();
}

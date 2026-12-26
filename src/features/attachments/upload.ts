import { archiveTypeOf } from "@/features/attachments/attachments";
import { MAX_ARCHIVE_SIZE_BYTES } from "@/features/attachments/attachments.schema";

export interface UploadedAttachment {
  id: number;
  key: string;
  url: string;
  fileName: string;
  mimeType: string;
  sizeInBytes: number;
}

/** What is wrong with a picked file, before any bytes are sent. */
export type ArchiveRejection = "type" | "too_large" | "empty";

export function checkArchiveFile(file: File): ArchiveRejection | null {
  if (!archiveTypeOf(file.name)) return "type";
  if (file.size > MAX_ARCHIVE_SIZE_BYTES) return "too_large";
  if (file.size <= 0) return "empty";
  return null;
}

export class ArchiveUploadError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ArchiveUploadError";
  }
}

function serverMessage(response: unknown) {
  if (
    response &&
    typeof response === "object" &&
    "message" in response &&
    typeof response.message === "string"
  ) {
    return response.message;
  }
  return "";
}

/**
 * Sends an archive as the raw request body, the one shape the Worker streams
 * to R2. XMLHttpRequest is used instead of fetch for its upload progress
 * events, which matter for a file that can be 100 MB.
 */
export function uploadArchive(
  file: File,
  options: { onProgress?: (fraction: number) => void } = {},
): Promise<UploadedAttachment> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `/api/attachments/upload?filename=${encodeURIComponent(file.name)}`,
    );
    xhr.setRequestHeader(
      "Content-Type",
      archiveTypeOf(file.name)?.mimeType ?? "application/octet-stream",
    );
    xhr.responseType = "json";
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        options.onProgress?.(Math.min(1, event.loaded / event.total));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response) {
        resolve(xhr.response as UploadedAttachment);
        return;
      }
      reject(
        new ArchiveUploadError(
          xhr.status,
          serverMessage(xhr.response) || `Upload failed (${xhr.status})`,
        ),
      );
    };
    xhr.onerror = () =>
      reject(new ArchiveUploadError(0, "The upload could not be sent."));
    xhr.onabort = () => reject(new ArchiveUploadError(0, "Upload cancelled."));
    xhr.send(file);
  });
}

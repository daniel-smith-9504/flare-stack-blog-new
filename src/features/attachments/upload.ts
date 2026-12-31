import { MAX_ATTACHMENT_SIZE_BYTES } from "@/features/attachments/attachments.schema";

export interface UploadedAttachment {
  id: number;
  key: string;
  url: string;
  fileName: string;
  mimeType: string;
  sizeInBytes: number;
}

/** What is wrong with a picked file, before any bytes are sent. */
export type AttachmentRejection = "too_large" | "empty";

export function checkAttachmentFile(file: File): AttachmentRejection | null {
  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) return "too_large";
  if (file.size <= 0) return "empty";
  return null;
}

export class AttachmentUploadError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AttachmentUploadError";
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
 * Sends a file as the raw request body, the one shape the Worker streams to
 * R2. XMLHttpRequest is used instead of fetch for its upload progress events,
 * which matter for a file that can be 100 MB.
 */
export function uploadAttachment(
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
      file.type || "application/octet-stream",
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
        new AttachmentUploadError(
          xhr.status,
          serverMessage(xhr.response) || `Upload failed (${xhr.status})`,
        ),
      );
    };
    xhr.onerror = () =>
      reject(new AttachmentUploadError(0, "The upload could not be sent."));
    xhr.onabort = () =>
      reject(new AttachmentUploadError(0, "Upload cancelled."));
    xhr.send(file);
  });
}

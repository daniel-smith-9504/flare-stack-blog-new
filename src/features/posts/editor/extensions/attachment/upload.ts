import type { Editor } from "@tiptap/core";
import { ARCHIVE_ACCEPT } from "@/features/attachments/attachments";
import {
  archiveRejectionMessage,
  archiveUploadErrorMessage,
} from "@/features/attachments/messages";
import { checkArchiveFile, uploadArchive } from "@/features/attachments/upload";
import { toast } from "@/lib/toast";
import { m } from "@/paraglide/messages";

async function uploadAndInsert(editor: Editor, file: File) {
  const rejection = checkArchiveFile(file);
  if (rejection) {
    toast.error(archiveRejectionMessage(rejection));
    return;
  }

  const toastId = toast.loading(
    m.attachments_uploading_progress({ name: file.name, percent: 0 }),
  );
  try {
    const attachment = await uploadArchive(file, {
      onProgress: (fraction) =>
        toast.loading(
          m.attachments_uploading_progress({
            name: file.name,
            percent: Math.round(fraction * 100),
          }),
          { id: toastId },
        ),
    });
    if (editor.isDestroyed) {
      toast.dismiss(toastId);
      return;
    }
    editor
      .chain()
      .focus()
      .insertAttachment({
        url: attachment.url,
        fileName: attachment.fileName,
        sizeInBytes: attachment.sizeInBytes,
      })
      .run();
    toast.success(m.attachments_upload_success({ name: attachment.fileName }), {
      id: toastId,
    });
  } catch (error) {
    toast.error(m.attachments_upload_failed({ name: file.name }), {
      id: toastId,
      description: archiveUploadErrorMessage(error),
    });
  }
}

/**
 * Opens the archive picker and, once a file is chosen, uploads it and
 * inserts the download card at the cursor. Shared by the slash menu and the
 * toolbar button.
 */
export function pickAndUploadAttachment(editor: Editor) {
  if (!editor.isEditable) return;
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ARCHIVE_ACCEPT;
  input.className = "sr-only";
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file) void uploadAndInsert(editor, file);
  });
  input.click();
}

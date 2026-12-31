import type { Editor } from "@tiptap/core";
import {
  attachmentRejectionMessage,
  attachmentUploadErrorMessage,
} from "@/features/attachments/messages";
import {
  checkAttachmentFile,
  uploadAttachment,
} from "@/features/attachments/upload";
import { toast } from "@/lib/toast";
import { m } from "@/paraglide/messages";

async function uploadAndInsert(editor: Editor, file: File) {
  const rejection = checkAttachmentFile(file);
  if (rejection) {
    toast.error(attachmentRejectionMessage(rejection));
    return;
  }

  const toastId = toast.loading(
    m.attachments_uploading_progress({ name: file.name, percent: 0 }),
  );
  try {
    const attachment = await uploadAttachment(file, {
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
      description: attachmentUploadErrorMessage(error),
    });
  }
}

/**
 * Opens the file picker and, once a file is chosen, uploads it and inserts
 * the download card at the cursor. Shared by the slash menu and the toolbar
 * button.
 */
export function pickAndUploadAttachment(editor: Editor) {
  if (!editor.isEditable) return;
  const input = document.createElement("input");
  input.type = "file";
  input.className = "sr-only";
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file) void uploadAndInsert(editor, file);
  });
  input.click();
}

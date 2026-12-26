import type { ReactNodeViewProps } from "@tiptap/react";
import { NodeViewWrapper } from "@tiptap/react";
import { Download, FileArchive, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { formatBytes } from "@/lib/utils";
import { m } from "@/paraglide/messages";

/** An archive attachment in the editor: a download card that selects and moves as one block. */
export function AttachmentView({
  node,
  editor,
  deleteNode,
}: ReactNodeViewProps) {
  const url = typeof node.attrs.url === "string" ? node.attrs.url : "";
  const fileName =
    typeof node.attrs.fileName === "string" ? node.attrs.fileName : "";
  const sizeInBytes =
    typeof node.attrs.sizeInBytes === "number" ? node.attrs.sizeInBytes : null;
  const name = fileName.trim() || m.attachment_fallback_name();

  return (
    <NodeViewWrapper
      data-type="attachment"
      className="attachment-block not-prose my-6 outline-none [&.ProseMirror-selectednode]:ring-2 [&.ProseMirror-selectednode]:ring-(--fuwari-primary)"
    >
      <div
        contentEditable={false}
        className="flex items-center gap-3 rounded-xl border border-(--fuwari-input-border) bg-(--fuwari-card-bg) px-4 py-3"
      >
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-(--fuwari-code-bg) fuwari-text-75"
          aria-hidden="true"
        >
          <FileArchive size={20} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-medium fuwari-text-90">
            {name}
          </span>
          <span className="text-xs fuwari-text-50">
            {sizeInBytes && sizeInBytes > 0
              ? `${formatBytes(sizeInBytes)} · ${m.attachment_file_kind()}`
              : m.attachment_file_kind()}
          </span>
        </span>
        {url ? (
          <a
            href={url}
            download={name}
            className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium fuwari-text-75 hover:bg-(--fuwari-btn-regular-bg) hover:fuwari-text-90"
            onMouseDown={(event) => event.preventDefault()}
          >
            <Download size={14} aria-hidden="true" />
            {m.attachment_download()}
          </a>
        ) : null}
        {editor.isEditable ? (
          <IconButton
            label={m.editor_attachment_remove()}
            size="xs"
            variant="quiet"
            tone="danger"
            className="shrink-0"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => deleteNode()}
          >
            <X size={16} />
          </IconButton>
        ) : null}
      </div>
    </NodeViewWrapper>
  );
}

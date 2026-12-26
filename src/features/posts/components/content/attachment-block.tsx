import { Download, FileArchive } from "lucide-react";
import { attachmentHref } from "@/features/posts/utils/attachment";
import { formatBytes } from "@/lib/utils";
import { m } from "@/paraglide/messages";

/** A downloadable archive attachment: its name, size and a download button. */
export function AttachmentBlock({
  url,
  fileName,
  sizeInBytes,
}: {
  url: string | null;
  fileName: string | null;
  sizeInBytes: number | null;
}) {
  const href = attachmentHref(url);
  const name = fileName?.trim() || m.attachment_fallback_name();
  const meta =
    typeof sizeInBytes === "number" && sizeInBytes > 0
      ? `${formatBytes(sizeInBytes)} · ${m.attachment_file_kind()}`
      : m.attachment_file_kind();

  const body = (
    <>
      <span
        className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-(--theme-plain-bg-hover,var(--fuwari-btn-regular-bg)) text-(--theme-accent)"
        aria-hidden="true"
      >
        <FileArchive size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <span className="truncate text-sm font-medium text-(--theme-surface-fg,var(--fuwari-fg))">
          {name}
        </span>
        <span className="text-xs fuwari-text-50">{meta}</span>
      </span>
      {href ? (
        <span className="flex shrink-0 items-center gap-1.5 rounded-lg bg-(--theme-tonal-bg) px-3 py-1.5 text-xs font-medium text-(--theme-tonal-fg)">
          <Download size={14} aria-hidden="true" />
          {m.attachment_download()}
        </span>
      ) : null}
    </>
  );

  return (
    <div className="not-prose my-6">
      {href ? (
        <a
          href={href}
          download={name}
          className="flex items-center gap-3 rounded-xl border border-(--theme-rule,var(--fuwari-input-border)) bg-(--theme-surface,var(--fuwari-card-bg)) px-4 py-3 no-underline transition-colors hover:border-(--theme-accent) active:scale-[0.99]"
        >
          {body}
        </a>
      ) : (
        <div className="flex items-center gap-3 rounded-xl border border-(--theme-rule,var(--fuwari-input-border)) bg-(--theme-surface,var(--fuwari-card-bg)) px-4 py-3">
          {body}
        </div>
      )}
    </div>
  );
}

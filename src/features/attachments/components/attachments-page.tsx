import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Download, FileArchive, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { AdminPage } from "@/components/admin/admin-page";
import { primaryActionOf } from "@/components/admin/primary-action-spec";
import { Button, buttonClass } from "@/components/ui/button";
import ConfirmationModal from "@/components/ui/confirmation-modal";
import { CopyButton } from "@/components/ui/copy-button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { ListCardRows } from "@/components/ui/list-card";
import { ARCHIVE_ACCEPT } from "@/features/attachments/attachments";
import type { Attachment } from "@/features/attachments/attachments.schema";
import { MAX_ARCHIVE_SIZE_MB } from "@/features/attachments/attachments.schema";
import {
  archiveRejectionMessage,
  archiveUploadErrorMessage,
} from "@/features/attachments/messages";
import { attachmentsQuery } from "@/features/attachments/queries";
import { checkArchiveFile, uploadArchive } from "@/features/attachments/upload";
import { ATTACHMENT_UPLOAD_ACTION } from "@/features/attachments/upload-action";
import { useExternalFileDrop } from "@/hooks/use-external-file-drop";
import { formatBytes, formatDate } from "@/lib/utils";
import { orpc, orpcClient } from "@/lib/orpc";
import { toast } from "@/lib/toast";
import { m } from "@/paraglide/messages";
import "./attachments-page.css";

function fullUrl(url: string) {
  return typeof window === "undefined"
    ? url
    : new URL(url, window.location.origin).toString();
}

export function AttachmentsPage() {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const { data, isPending, isError, refetch } = useQuery(attachmentsQuery);
  const [uploading, setUploading] = useState<{
    name: string;
    progress: number;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Attachment | null>(null);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: orpc.attachments.key() });

  const removeMutation = useMutation({
    mutationFn: (key: string) => orpcClient.attachments.remove({ key }),
    onSuccess: async () => {
      setDeleteTarget(null);
      toast.success(m.attachments_delete_success());
      await invalidate();
    },
    onError: () => toast.error(m.attachments_delete_failed()),
  });

  const uploadFiles = async (files: Array<File>) => {
    if (uploading) return;
    for (const file of files) {
      const rejection = checkArchiveFile(file);
      if (rejection) {
        toast.error(archiveRejectionMessage(rejection));
        continue;
      }
      setUploading({ name: file.name, progress: 0 });
      const toastId = toast.loading(
        m.attachments_uploading({ name: file.name }),
      );
      try {
        await uploadArchive(file, {
          onProgress: (fraction) => {
            setUploading({ name: file.name, progress: fraction });
            toast.loading(
              m.attachments_uploading_progress({
                name: file.name,
                percent: Math.round(fraction * 100),
              }),
              { id: toastId },
            );
          },
        });
        toast.success(m.attachments_upload_success({ name: file.name }), {
          id: toastId,
        });
        await invalidate();
      } catch (error) {
        toast.error(m.attachments_upload_failed({ name: file.name }), {
          id: toastId,
          description: archiveUploadErrorMessage(error),
        });
      } finally {
        setUploading(null);
      }
    }
  };

  const openFilePicker = () => fileRef.current?.click();
  const { dropping, handlers: dropHandlers } = useExternalFileDrop((files) => {
    void uploadFiles(Array.from(files));
  });
  const items = data ?? [];
  const totalBytes = items.reduce(
    (sum, attachment) => sum + attachment.sizeInBytes,
    0,
  );

  return (
    <AdminPage
      className="attachments-workspace"
      title={m.attachments_title()}
      count={
        data
          ? m.attachments_stats({
              count: data.length,
              size: formatBytes(totalBytes),
            })
          : "—"
      }
      primaryAction={primaryActionOf(ATTACHMENT_UPLOAD_ACTION, {
        disabled: uploading !== null,
        loading: uploading !== null,
        onClick: openFilePicker,
      })}
      body="list"
      inset={false}
      stackOnPhone
      {...dropHandlers}
    >
      <Input
        ref={fileRef}
        type="file"
        className="sr-only"
        multiple
        accept={ARCHIVE_ACCEPT}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void uploadFiles(files);
        }}
      />
      {uploading ? (
        <div className="attachments-uploading" role="status">
          <span className="attachments-uploading-name">
            {m.attachments_uploading_progress({
              name: uploading.name,
              percent: Math.round(uploading.progress * 100),
            })}
          </span>
          <span className="attachments-uploading-bar" aria-hidden="true">
            <span
              style={{ width: `${Math.round(uploading.progress * 100)}%` }}
            />
          </span>
        </div>
      ) : null}
      <ListCardRows
        className="attachments-rows"
        aria-busy={isPending || uploading !== null}
        data-dropping={dropping || undefined}
      >
        {isPending ? (
          Array.from({ length: 3 }, (_, index) => (
            <div
              key={index}
              className="attachments-row attachments-row-skeleton"
              aria-hidden="true"
            >
              <span className="attachments-skeleton-icon" />
              <span className="attachments-skeleton-text" />
              <span className="attachments-skeleton-action" />
            </div>
          ))
        ) : isError ? (
          <EmptyState
            variant="tile"
            role="alert"
            icon={CircleAlert}
            description={m.attachments_load_fail()}
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
              >
                {m.attachments_load_retry()}
              </Button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyState
            variant="tile"
            icon={FileArchive}
            title={m.attachments_empty()}
            description={m.attachments_empty_hint({
              maxSizeMb: MAX_ARCHIVE_SIZE_MB,
            })}
            action={
              <Button variant="outline" size="sm" onClick={openFilePicker}>
                {m.attachments_choose()}
              </Button>
            }
          />
        ) : (
          items.map((attachment) => (
            <div key={attachment.key} className="attachments-row">
              <span className="attachments-row-icon" aria-hidden="true">
                <FileArchive size={20} />
              </span>
              <div className="attachments-row-main">
                <span className="attachments-row-name">
                  {attachment.fileName}
                </span>
                <span className="attachments-row-meta">
                  {formatBytes(attachment.sizeInBytes)} ·{" "}
                  {formatDate(attachment.createdAt)}
                </span>
              </div>
              <div className="attachments-row-actions">
                <CopyButton
                  text={fullUrl(attachment.url)}
                  label={m.attachments_copy_link()}
                  copiedLabel={m.attachments_link_copied()}
                />
                <a
                  href={attachment.url}
                  download={attachment.fileName}
                  aria-label={m.attachments_download({
                    name: attachment.fileName,
                  })}
                  className={buttonClass({
                    variant: "quiet",
                    size: "xs",
                    className: "attachments-row-action",
                  })}
                >
                  <Download size={16} />
                </a>
                <IconButton
                  label={m.attachments_delete({ name: attachment.fileName })}
                  onClick={() => setDeleteTarget(attachment)}
                  className="attachments-row-action attachments-row-delete"
                >
                  <Trash2 size={16} />
                </IconButton>
              </div>
            </div>
          ))
        )}
      </ListCardRows>
      <ConfirmationModal
        isOpen={deleteTarget !== null}
        onClose={() => {
          if (!removeMutation.isPending) setDeleteTarget(null);
        }}
        onConfirm={() => {
          if (deleteTarget) removeMutation.mutate(deleteTarget.key);
        }}
        title={m.attachments_delete_title()}
        message={
          deleteTarget
            ? m.attachments_delete_message({ name: deleteTarget.fileName })
            : ""
        }
        confirmLabel={m.attachments_delete_confirm()}
        isDanger
        isLoading={removeMutation.isPending}
      />
    </AdminPage>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { AttachmentsPage } from "@/features/attachments/components/attachments-page";
import { ATTACHMENT_UPLOAD_ACTION } from "@/features/attachments/upload-action";
import { m } from "@/paraglide/messages";

export const Route = createFileRoute("/admin/attachments")({
  ssr: false,
  component: AttachmentsPage,
  staticData: { primaryAction: ATTACHMENT_UPLOAD_ACTION },
  loader: () => ({
    title: m.attachments_title(),
  }),
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData?.title,
      },
    ],
  }),
});

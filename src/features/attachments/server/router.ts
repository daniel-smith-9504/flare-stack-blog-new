import { z } from "zod";
import {
  AttachmentKeyInputSchema,
  AttachmentSelectSchema,
  DeleteAttachmentResultSchema,
} from "@/features/attachments/attachments.schema";
import * as AttachmentService from "@/features/attachments/service/attachments.service";
import { adminProcedure } from "@/lib/orpc/procedure";
import { unwrapResult } from "@/lib/orpc/unwrap-result";

const attachmentErrors = {
  ATTACHMENT_NOT_FOUND: { status: 404, message: "Attachment not found." },
} as const;

const list = adminProcedure
  .route({
    method: "GET",
    path: "/admin/attachments",
    summary: "List archive attachments",
    description:
      "Lists the uploaded archive attachments, newest first. Each item's url is the download address (/files/{key}) to use as the url of an attachment block in a post body. Upload an archive with POST /api/attachments/upload?filename=… (raw request body, at most 100 MB).",
    tags: ["Admin Attachments"],
  })
  .output(z.array(AttachmentSelectSchema))
  .handler(({ context }) => AttachmentService.list(context));

const remove = adminProcedure
  .errors({ ATTACHMENT_NOT_FOUND: attachmentErrors.ATTACHMENT_NOT_FOUND })
  .route({
    method: "DELETE",
    path: "/admin/attachments/{key}",
    summary: "Delete an archive attachment",
    description:
      "Deletes the archive's record and its file. Posts that embed its address keep the address, but downloads of it answer 404 afterwards. Answers 404 ATTACHMENT_NOT_FOUND when no attachment has the key. Cannot be undone.",
    tags: ["Admin Attachments"],
  })
  .input(AttachmentKeyInputSchema)
  .output(DeleteAttachmentResultSchema)
  .handler(({ context, input, errors }) =>
    unwrapResult(AttachmentService.remove(context, input.key), {
      ATTACHMENT_NOT_FOUND: () => {
        throw errors.ATTACHMENT_NOT_FOUND();
      },
    }),
  );

export default {
  list,
  remove,
};

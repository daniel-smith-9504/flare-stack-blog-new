import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/attachments/upload")({
  server: {
    handlers: {
      /**
       * Archive uploads take the raw request body so the Worker can stream a
       * file up to 100 MB into R2 without buffering it, which the JSON and
       * multipart handler for `/api/*` does not do.
       */
      POST: async ({ request, context }) => {
        const [{ handleAttachmentUpload }, { createApiContext }] =
          await Promise.all([
            import("@/features/attachments/server/upload"),
            import("@/lib/orpc/create-context"),
          ]);
        return handleAttachmentUpload(
          createApiContext(request.headers, context.env, context.executionCtx),
          request,
        );
      },
    },
  },
});

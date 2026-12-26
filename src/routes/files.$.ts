import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/files/$")({
  server: {
    handlers: {
      GET: async ({ request, context }) => {
        const key = new URL(request.url).pathname.slice("/files/".length);
        if (!key) {
          return new Response("File key is required", { status: 400 });
        }

        try {
          // Public pages don't load the attachment service for every request.
          const [{ getDb }, AttachmentService] = await Promise.all([
            import("@/lib/db"),
            import("@/features/attachments/service/attachments.service"),
          ]);
          return await AttachmentService.handleFileRequest(
            { env: context.env, db: getDb(context.env) },
            key,
          );
        } catch (error) {
          console.error(
            JSON.stringify({
              message: "r2 attachment fetch failed",
              key,
              error: error instanceof Error ? error.message : String(error),
            }),
          );
          return new Response("Internal server error", { status: 500 });
        }
      },
    },
  },
});

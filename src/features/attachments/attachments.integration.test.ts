import { env } from "cloudflare:workers";
import { createMockExecutionCtx, seedAdminApiKey } from "tests/test-utils";
import { describe, expect, it } from "vitest";
import type { Attachment } from "@/features/attachments/attachments.schema";
import { handleAttachmentUpload } from "@/features/attachments/server/upload";
import { handleFileRequest } from "@/features/attachments/service/attachments.service";
import { getDb } from "@/lib/db";
import { createApiContext } from "@/lib/orpc/create-context";
import { openAPIHandler } from "@/lib/orpc/openapi-handler";

/** A minimal ZIP local file header; the server stores uploads as opaque bytes. */
const ZIP_BYTES = new Uint8Array([
  0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x00, 0x00, 1, 2, 3, 4,
]);

function uploadRequest(
  apiKey: string | null,
  fileName: string,
  options: {
    bytes?: Uint8Array;
    contentLength?: string;
    contentType?: string;
  } = {},
) {
  const bytes = options.bytes ?? ZIP_BYTES;
  const headers = new Headers({
    "content-type": options.contentType ?? "application/zip",
    "content-length": options.contentLength ?? String(bytes.byteLength),
  });
  if (apiKey) headers.set("x-api-key", apiKey);
  return new Request(
    `http://localhost:3000/api/attachments/upload?filename=${encodeURIComponent(fileName)}`,
    {
      method: "POST",
      headers,
      body: new Blob([Uint8Array.from(bytes)]),
    },
  );
}

async function upload(
  apiKey: string | null,
  fileName: string,
  options?: {
    bytes?: Uint8Array;
    contentLength?: string;
    contentType?: string;
  },
) {
  const request = uploadRequest(apiKey, fileName, options);
  const response = await handleAttachmentUpload(
    createApiContext(request.headers, env, createMockExecutionCtx()),
    request,
  );
  const body = (await response.json()) as
    | Attachment
    | { code?: string; message?: string };
  return { status: response.status, body };
}

async function adminRequest(apiKey: string, path: string, method = "GET") {
  const request = new Request(`http://localhost:3000/api${path}`, {
    method,
    headers: { "x-api-key": apiKey },
  });
  const { response } = await openAPIHandler.handle(request, {
    prefix: "/api",
    context: createApiContext(request.headers, env, createMockExecutionCtx()),
  });
  if (!response) throw new Error(`No route matched ${method} ${path}`);
  const raw = await response.text();
  return {
    status: response.status,
    body: raw ? (JSON.parse(raw) as Record<string, unknown>) : null,
  };
}

async function download(key: string) {
  return handleFileRequest({ env, db: getDb(env) }, key);
}

describe("file attachments", () => {
  it("stores an uploaded archive in R2 and serves it as a download", async () => {
    const apiKey = await seedAdminApiKey();
    const { status, body } = await upload(apiKey, " 网站资料 v2.zip ");
    expect(status).toBe(200);
    const attachment = body as Attachment;
    expect(attachment).toMatchObject({
      fileName: "网站资料 v2.zip",
      mimeType: "application/zip",
      sizeInBytes: ZIP_BYTES.byteLength,
    });
    expect(attachment.key).toMatch(/^attachments-[0-9a-f-]{36}\.zip$/);
    expect(attachment.url).toBe(`/files/${attachment.key}`);

    const response = await download(attachment.key);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/zip");
    expect(response.headers.get("Content-Length")).toBe(
      String(ZIP_BYTES.byteLength),
    );
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Content-Disposition")).toContain(
      `filename*=UTF-8''${encodeURIComponent("网站资料 v2.zip")}`,
    );
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(ZIP_BYTES);
  });

  it("stores any file, with its name and type, and serves it as a download", async () => {
    const apiKey = await seedAdminApiKey();
    const bytes = new TextEncoder().encode("hello notes\n");
    const { status, body } = await upload(apiKey, "notes.txt", {
      bytes,
      contentType: "text/plain; charset=utf-8",
    });
    expect(status).toBe(200);
    const attachment = body as Attachment;
    expect(attachment).toMatchObject({
      fileName: "notes.txt",
      mimeType: "text/plain",
      sizeInBytes: bytes.byteLength,
    });
    expect(attachment.key).toMatch(/^attachments-[0-9a-f-]{36}\.txt$/);
    expect(attachment.url).toBe(`/files/${attachment.key}`);

    const response = await download(attachment.key);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/plain");
    expect(response.headers.get("Content-Disposition")).toContain(
      `filename*=UTF-8''${encodeURIComponent("notes.txt")}`,
    );
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);

    const noExtension = await upload(apiKey, "README", {
      bytes,
      contentType: "application/octet-stream",
    });
    expect(noExtension.status).toBe(200);
    expect((noExtension.body as Attachment).key).toMatch(
      /^attachments-[0-9a-f-]{36}$/,
    );
  });

  it("refuses anonymous uploads and invalid file names", async () => {
    const apiKey = await seedAdminApiKey();
    expect((await upload(null, "资料.zip")).status).toBe(401);
    expect((await upload(apiKey, "")).status).toBe(400);
    expect((await upload(apiKey, "   ")).status).toBe(400);
    expect((await upload(apiKey, ".")).status).toBe(400);
  });

  it("enforces the 100 MB limit before reading the body", async () => {
    const apiKey = await seedAdminApiKey();
    const { status } = await upload(apiKey, "big.zip", {
      contentLength: String(100 * 1024 * 1024 + 1),
    });
    expect(status).toBe(413);
  });

  it("lists attachments newest first and deletes one with its file", async () => {
    const apiKey = await seedAdminApiKey();
    const first = (await upload(apiKey, "first.zip")).body as Attachment;
    const second = (await upload(apiKey, "second.tar.gz")).body as Attachment;

    const listed = await adminRequest(apiKey, "/admin/attachments");
    expect(listed.status).toBe(200);
    const items = listed.body as unknown as Array<Attachment>;
    const keys = items.map((item) => item.key);
    expect(keys.indexOf(second.key)).toBeLessThan(keys.indexOf(first.key));

    const removed = await adminRequest(
      apiKey,
      `/admin/attachments/${second.key}`,
      "DELETE",
    );
    expect(removed.status).toBe(200);
    expect(removed.body).toEqual({ success: true });

    expect((await download(second.key)).status).toBe(404);
    expect((await download(first.key)).status).toBe(200);

    const again = await adminRequest(
      apiKey,
      `/admin/attachments/${second.key}`,
      "DELETE",
    );
    expect(again.status).toBe(404);
    expect(again.body?.code).toBe("ATTACHMENT_NOT_FOUND");
  });

  it("does not serve keys that have no attachment record", async () => {
    expect(
      (await download("attachments-123e4567-e89b-42d3-a456-426614174000.zip"))
        .status,
    ).toBe(404);
    expect((await download("some-other-object")).status).toBe(404);
  });
});

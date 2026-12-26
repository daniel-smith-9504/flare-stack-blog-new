import { describe, expect, it } from "vitest";
import {
  archiveTypeOf,
  attachmentKeyOf,
  cleanArchiveName,
  contentDisposition,
  isAttachmentKey,
} from "./attachments";
import {
  MAX_ARCHIVE_SIZE_BYTES,
  MAX_ARCHIVE_SIZE_MB,
} from "./attachments.schema";

const UUID = "123e4567-e89b-42d3-a456-426614174000";

describe("archive types", () => {
  it("recognises the archive extensions, longest suffix first", () => {
    expect(archiveTypeOf("资料.ZIP")).toEqual({
      extension: ".zip",
      mimeType: "application/zip",
    });
    expect(archiveTypeOf("site.tar.gz")).toEqual({
      extension: ".tar.gz",
      mimeType: "application/gzip",
    });
    expect(archiveTypeOf("notes.7z")?.mimeType).toBe(
      "application/x-7z-compressed",
    );
  });

  it("refuses files that are not archives", () => {
    expect(archiveTypeOf("photo.png")).toBeNull();
    expect(archiveTypeOf("archive")).toBeNull();
    expect(archiveTypeOf("")).toBeNull();
  });
});

describe("cleanArchiveName", () => {
  it("keeps the name and reads its type", () => {
    expect(cleanArchiveName(" 网站源码 v2.zip ")).toEqual({
      fileName: "网站源码 v2.zip",
      extension: ".zip",
      mimeType: "application/zip",
    });
  });

  it("drops control characters and path separators", () => {
    expect(cleanArchiveName("a\u0000b/c\\d.zip")?.fileName).toBe("ab-c-d.zip");
  });

  it("cuts a long name keeping the extension", () => {
    const cleaned = cleanArchiveName(`${"长".repeat(300)}.tar.gz`);
    expect(cleaned?.fileName.endsWith(".tar.gz")).toBe(true);
    expect(cleaned?.fileName.length).toBeLessThanOrEqual(255);
  });

  it("refuses a name without a stem and non-archives", () => {
    expect(cleanArchiveName(".zip")).toBeNull();
    expect(cleanArchiveName("script.js")).toBeNull();
    expect(cleanArchiveName("")).toBeNull();
  });
});

describe("attachment keys and addresses", () => {
  it("accepts only keys the upload generates", () => {
    expect(isAttachmentKey(`attachments-${UUID}.zip`)).toBe(true);
    expect(isAttachmentKey(`attachments-${UUID}.tar.gz`)).toBe(true);
    expect(isAttachmentKey(`${UUID}.zip`)).toBe(false);
    expect(isAttachmentKey(`attachments/${UUID}.zip`)).toBe(false);
    expect(isAttachmentKey(`attachments-${UUID}.png`)).toBe(false);
  });

  it("reads the key out of a /files address", () => {
    expect(attachmentKeyOf(`/files/attachments-${UUID}.zip`)).toBe(
      `attachments-${UUID}.zip`,
    );
    expect(attachmentKeyOf(`/images/${UUID}.webp`)).toBeUndefined();
    expect(attachmentKeyOf("https://example.com/a.zip")).toBeUndefined();
  });

  it("writes a download header with an ASCII fallback and the UTF-8 name", () => {
    expect(contentDisposition('资料"v2".zip')).toBe(
      `attachment; filename="__'v2'.zip"; filename*=UTF-8''${encodeURIComponent('资料"v2".zip')}`,
    );
  });
});

describe("archive size limit", () => {
  it("matches Cloudflare Workers' 100 MB request body limit", () => {
    expect(MAX_ARCHIVE_SIZE_MB).toBe(100);
    expect(MAX_ARCHIVE_SIZE_BYTES).toBe(100 * 1024 * 1024);
  });
});

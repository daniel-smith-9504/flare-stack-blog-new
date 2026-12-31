import { describe, expect, it } from "vitest";
import {
  attachmentKeyOf,
  cleanFileName,
  contentDisposition,
  isAttachmentKey,
} from "./attachments";
import {
  MAX_ATTACHMENT_SIZE_BYTES,
  MAX_ATTACHMENT_SIZE_MB,
} from "./attachments.schema";

const UUID = "123e4567-e89b-42d3-a456-426614174000";

describe("cleanFileName", () => {
  it("keeps any file name and its simple extension", () => {
    expect(cleanFileName(" 网站源码 v2.zip ")).toEqual({
      fileName: "网站源码 v2.zip",
      extension: ".zip",
    });
    expect(cleanFileName("report.PDF")).toEqual({
      fileName: "report.PDF",
      extension: ".pdf",
    });
    expect(cleanFileName("notes.txt")).toEqual({
      fileName: "notes.txt",
      extension: ".txt",
    });
  });

  it("allows files without an extension or with a leading dot", () => {
    expect(cleanFileName("README")).toEqual({
      fileName: "README",
      extension: "",
    });
    expect(cleanFileName(".env")).toEqual({
      fileName: ".env",
      extension: "",
    });
  });

  it("only keeps a short simple suffix in the key extension", () => {
    expect(cleanFileName("backup.tar.gz")?.extension).toBe(".gz");
    expect(cleanFileName("archive.final.7Z")?.extension).toBe(".7z");
    expect(cleanFileName(`file.${"x".repeat(17)}`)?.extension).toBe("");
  });

  it("drops control characters and path separators", () => {
    expect(cleanFileName("a\u0000b/c\\d.zip")?.fileName).toBe("ab-c-d.zip");
  });

  it("cuts a long name keeping the extension", () => {
    const cleaned = cleanFileName(`${"长".repeat(300)}.tar.gz`);
    expect(cleaned?.fileName.endsWith(".gz")).toBe(true);
    expect(cleaned?.fileName.length).toBeLessThanOrEqual(255);
    const noExtension = cleanFileName("长".repeat(300));
    expect(noExtension?.fileName.length).toBe(255);
  });

  it("refuses an empty or dot-only name", () => {
    expect(cleanFileName("")).toBeNull();
    expect(cleanFileName("   ")).toBeNull();
    expect(cleanFileName(".")).toBeNull();
    expect(cleanFileName("..")).toBeNull();
    expect(cleanFileName("\u0000")).toBeNull();
  });
});

describe("attachment keys and addresses", () => {
  it("accepts only keys the upload generates", () => {
    expect(isAttachmentKey(`attachments-${UUID}.zip`)).toBe(true);
    expect(isAttachmentKey(`attachments-${UUID}.tar.gz`)).toBe(true);
    expect(isAttachmentKey(`attachments-${UUID}.pdf`)).toBe(true);
    expect(isAttachmentKey(`attachments-${UUID}`)).toBe(true);
    expect(isAttachmentKey(`${UUID}.zip`)).toBe(false);
    expect(isAttachmentKey(`attachments/${UUID}.zip`)).toBe(false);
    expect(isAttachmentKey(`attachments-${UUID}..zip`)).toBe(false);
    expect(isAttachmentKey(`attachments-${UUID}.${"x".repeat(17)}`)).toBe(
      false,
    );
  });

  it("reads the key out of a /files address", () => {
    expect(attachmentKeyOf(`/files/attachments-${UUID}.pdf`)).toBe(
      `attachments-${UUID}.pdf`,
    );
    expect(attachmentKeyOf(`/images/${UUID}.webp`)).toBeUndefined();
    expect(attachmentKeyOf("https://example.com/a.zip")).toBeUndefined();
  });

  it("writes a download header with an ASCII fallback and the UTF-8 name", () => {
    expect(contentDisposition('报告"v2".pdf')).toBe(
      `attachment; filename="__'v2'.pdf"; filename*=UTF-8''${encodeURIComponent('报告"v2".pdf')}`,
    );
  });
});

describe("attachment size limit", () => {
  it("matches Cloudflare Workers' 100 MB request body limit", () => {
    expect(MAX_ATTACHMENT_SIZE_MB).toBe(100);
    expect(MAX_ATTACHMENT_SIZE_BYTES).toBe(100 * 1024 * 1024);
  });
});

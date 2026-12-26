/**
 * Only the site's own `/files/…` downloads and http(s) addresses become a
 * link; anything else (say a `javascript:` address) shows no link at all.
 */
export function attachmentHref(url: string | null | undefined) {
  const value = url?.trim();
  if (!value) return undefined;
  if (value.startsWith("/files/")) return value;
  if (/^https?:\/\//i.test(value)) return value;
  return undefined;
}

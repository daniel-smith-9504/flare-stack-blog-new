import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

/** A Post page's path; the only page the statistics count. */
const POST_PAGE = /^\/post\/[^/]+\/?$/;

/**
 * Reports each Post page a visitor opens to this site's own collector
 * (`/api/track`). Every other page (the home page, the Posts list, Moments and
 * the rest) is left out of the statistics, as is anything opened while
 * previewing a Theme.
 */
export function PageViewTracker() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const searchStr = useLocation({ select: (location) => location.searchStr });
  const reported = useRef<string | null>(null);

  useEffect(() => {
    if (reported.current === pathname) return;
    reported.current = pathname;

    if (!POST_PAGE.test(pathname)) return;
    const search = new URLSearchParams(searchStr.replace(/^\?/u, ""));
    if (search.has("themePreview")) return;

    const body = JSON.stringify({
      path: pathname,
      referrer: document.referrer,
    });
    try {
      const queued = navigator.sendBeacon?.(
        "/api/track",
        new Blob([body], { type: "application/json" }),
      );
      if (!queued) {
        void fetch("/api/track", {
          method: "POST",
          body,
          headers: { "Content-Type": "application/json" },
          keepalive: true,
        }).catch(() => undefined);
      }
    } catch {
      // The visitor's page is not affected by a failed report.
    }
  }, [pathname, searchStr]);

  return null;
}

import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

/**
 * Paths the collector never records: the home page is left out of the
 * statistics, and the Admin and API are not read pages.
 */
const UNTRACKED = /^\/(admin|api|login|auth)(\/|$)/;

/**
 * Reports each public page a visitor opens to this site's own collector
 * (`/api/track`). Nothing is sent from the Admin or while previewing a Theme.
 */
export function PageViewTracker() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const searchStr = useLocation({ select: (location) => location.searchStr });
  const reported = useRef<string | null>(null);

  useEffect(() => {
    if (reported.current === pathname) return;
    reported.current = pathname;

    if (pathname === "/" || UNTRACKED.test(pathname)) return;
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

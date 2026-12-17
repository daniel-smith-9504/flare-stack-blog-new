import {
  AnalyticsInputSchema,
  AnalyticsReportSchema,
  ResetAnalyticsResultSchema,
} from "@/features/analytics/analytics.schema";
import {
  getAnalyticsReport,
  resetAnalytics,
} from "@/features/analytics/service/analytics.service";
import { adminProcedure, browserAdminProcedure } from "@/lib/orpc/procedure";

const report = adminProcedure
  .route({
    method: "GET",
    path: "/admin/analytics",
    summary: "Get the site's own page views",
    description:
      "Page views recorded by this Worker: totals, a daily series, and the top pages, Posts, referrers, places and devices of the window. The home page is not counted.",
    tags: ["Admin Analytics"],
  })
  .input(AnalyticsInputSchema)
  .output(AnalyticsReportSchema)
  .handler(({ context, input }) => getAnalyticsReport(context, input));

const reset = browserAdminProcedure
  .route({
    method: "POST",
    path: "/admin/analytics/reset",
    summary: "Delete all recorded page views",
    description:
      "Deletes every recorded page view, clears the cached post popularity snapshot and purges the public pages that show view counts. This cannot be undone. Only an Admin's browser session can call this.",
    tags: ["Admin Analytics"],
  })
  .output(ResetAnalyticsResultSchema)
  .handler(({ context }) => resetAnalytics(context));

export default { report, reset };

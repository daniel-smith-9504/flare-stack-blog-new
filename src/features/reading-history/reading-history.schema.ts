import { z } from "zod";
import { coercedDate } from "@/lib/orpc/dates";

export const ReadingHistorySchema = z.object({
  summary: z.object({
    posts: z.number().int(),
  }),
  posts: z.array(
    z.object({
      id: z.number().int(),
      title: z.string(),
      slug: z.string(),
      lastReadAt: coercedDate,
    }),
  ),
});

export type ReadingHistory = z.infer<typeof ReadingHistorySchema>;

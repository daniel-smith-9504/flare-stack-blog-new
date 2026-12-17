import { z } from "zod";
import { PathIdSchema } from "@/lib/orpc/path-ids";

export const AiBatchTargetsResultSchema = z.object({
  posts: z.array(
    z.object({
      id: z.number().int().positive(),
      title: z.string(),
      hasSummary: z.boolean(),
      hasTags: z.boolean(),
    }),
  ),
  total: z.number().int().nonnegative(),
  withSummary: z.number().int().nonnegative(),
  withTags: z.number().int().nonnegative(),
});

export const AiEnrichPostInputSchema = z.strictObject({
  id: PathIdSchema,
  regenerateSummary: z
    .boolean()
    .describe(
      "Overwrite an existing summary; when false only posts without one get a summary.",
    ),
  regenerateTags: z
    .boolean()
    .describe(
      "Replace existing tags; when false only posts without tags get tags.",
    ),
});

export const AiEnrichPostResultSchema = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  summaryUpdated: z.boolean(),
  tagsUpdated: z.boolean(),
});

export type AiBatchTargetsResult = z.infer<typeof AiBatchTargetsResultSchema>;
export type AiEnrichPostInput = z.infer<typeof AiEnrichPostInputSchema>;
export type AiEnrichPostResult = z.infer<typeof AiEnrichPostResultSchema>;

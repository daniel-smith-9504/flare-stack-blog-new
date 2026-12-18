import { z } from "zod";
import { PathIdSchema } from "@/lib/orpc/path-ids";

export const AiBatchTargetsResultSchema = z.object({
  posts: z.array(
    z.object({
      id: z.number().int().positive(),
      title: z.string(),
      hasSummary: z.boolean(),
      hasTags: z.boolean(),
      hasCategory: z.boolean(),
    }),
  ),
  total: z.number().int().nonnegative(),
  withSummary: z.number().int().nonnegative(),
  withTags: z.number().int().nonnegative(),
  withCategory: z.number().int().nonnegative(),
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
  regenerateCategory: z
    .boolean()
    .describe(
      "Re-pick the category; when false only posts without a category get one.",
    ),
});

export const AiEnrichPostResultSchema = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  summaryUpdated: z.boolean(),
  tagsUpdated: z.boolean(),
  categoryUpdated: z.boolean(),
  published: z
    .boolean()
    .describe(
      "True when a live post was automatically republished with the new summary or tags.",
    ),
  publishFailed: z
    .boolean()
    .describe(
      "True when the post is live but publishing the new summary or tags failed.",
    ),
});

export type AiBatchTargetsResult = z.infer<typeof AiBatchTargetsResultSchema>;
export type AiEnrichPostInput = z.infer<typeof AiEnrichPostInputSchema>;
export type AiEnrichPostResult = z.infer<typeof AiEnrichPostResultSchema>;

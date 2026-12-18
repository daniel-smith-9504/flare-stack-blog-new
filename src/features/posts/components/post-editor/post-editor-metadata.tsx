import { RefreshCw, Sparkles } from "lucide-react";
import type { ComponentProps } from "react";
import TextareaAutosize from "react-textarea-autosize";
import { Button } from "@/components/ui/button";
import DatePicker from "@/components/ui/date-picker";
import { FormField } from "@/components/ui/form-field";
import { Spinner } from "@/components/ui/spinner";
import { CategorySelect } from "@/features/categories/components/category-select";
import { pickedPublishDate } from "@/features/posts/utils/date";
import {
  isReservedPostSlug,
  isValidPostSlug,
  POST_SLUG_MAX_LENGTH,
} from "@/features/posts/utils/post-fields";
import { TagSelector } from "@/features/tags/components/tag-selector";
import { m } from "@/paraglide/messages";
import { PostEditorCover } from "./post-editor-cover";
import type { PostEditorData } from "./types";

interface PostEditorMetadataProps {
  post: PostEditorData;
  isGeneratingSlug: boolean;
  isGeneratingSummary: boolean;
  isGeneratingTags: boolean;
  isGeneratingCategory: boolean;
  /** Set when the last save was refused because another post uses the slug. */
  slugTaken: boolean;
  onPostChange: (updates: Partial<PostEditorData>) => void;
  onGenerateSlug: () => void;
  onGenerateSummary: () => void;
  onGenerateTags: () => void;
  onGenerateCategory: () => void;
}

export function PostEditorMetadata({
  post,
  isGeneratingSlug,
  isGeneratingSummary,
  isGeneratingTags,
  isGeneratingCategory,
  slugTaken,
  onPostChange,
  onGenerateSlug,
  onGenerateSummary,
  onGenerateTags,
  onGenerateCategory,
}: PostEditorMetadataProps) {
  const slugError = !isValidPostSlug(post.slug ?? "")
    ? isReservedPostSlug((post.slug ?? "").trim())
      ? m.editor_meta_slug_reserved()
      : m.editor_meta_slug_invalid()
    : slugTaken
      ? m.editor_meta_slug_taken()
      : undefined;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 custom-scrollbar">
        <PostEditorCover
          cover={post.cover}
          onChange={(next) => onPostChange(next)}
        />

        <FormField
          label={m.editor_meta_category()}
          action={
            <AiGenerateButton
              generating={isGeneratingCategory}
              label={m.editor_ai_generate_category()}
              onClick={onGenerateCategory}
            />
          }
        >
          <CategorySelect
            value={post.categoryId}
            onChange={(categoryId) => onPostChange({ categoryId })}
          />
        </FormField>

        <FormField
          label={m.editor_meta_tags()}
          action={
            <AiGenerateButton
              generating={isGeneratingTags}
              label={m.editor_ai_generate_tags()}
              onClick={onGenerateTags}
            />
          }
        >
          <TagSelector
            value={post.tagIds}
            onChange={(tagIds) => onPostChange({ tagIds })}
          />
        </FormField>

        <FormField label={m.editor_meta_link()} error={slugError}>
          <SlugInput
            value={post.slug || ""}
            maxLength={POST_SLUG_MAX_LENGTH}
            onChange={(e) => onPostChange({ slug: e.target.value })}
            generating={isGeneratingSlug}
            onGenerate={onGenerateSlug}
          />
        </FormField>

        <FormField label={m.editor_meta_date()}>
          <DatePicker
            today={post.serverToday}
            maxDate={post.serverToday}
            value={
              post.publishedAt
                ? post.publishedAt.toISOString().slice(0, 10)
                : ""
            }
            onChange={(dateStr) => {
              if (dateStr && dateStr > post.serverToday) return;
              onPostChange({
                publishedAt: dateStr
                  ? pickedPublishDate(dateStr, post.serverToday)
                  : null,
              });
            }}
          />
        </FormField>

        <FormField
          label={m.editor_meta_summary()}
          action={
            <AiGenerateButton
              generating={isGeneratingSummary}
              label={m.editor_ai_generate_summary()}
              onClick={onGenerateSummary}
            />
          }
        >
          <TextareaAutosize
            value={post.summary || ""}
            onChange={(e) => onPostChange({ summary: e.target.value })}
            placeholder={m.editor_summary_placeholder()}
            minRows={3}
            className="fuwari-input resize-none"
          />
        </FormField>
      </div>
    </div>
  );
}

function SlugInput({
  generating,
  onGenerate,
  ...props
}: ComponentProps<"input"> & {
  generating: boolean;
  onGenerate: () => void;
}) {
  return (
    <div className="fuwari-field-shell gap-1">
      <span className="shrink-0">/post/</span>
      <input type="text" placeholder="your-post-slug" {...props} />
      <button
        type="button"
        onClick={() => {
          if (!generating) onGenerate();
        }}
        aria-disabled={generating}
        className="fuwari-field-button"
        aria-label={m.editor_meta_auto_generate()}
      >
        {generating ? <Spinner size={14} /> : <RefreshCw size={14} />}
      </button>
    </div>
  );
}

function AiGenerateButton({
  generating,
  label,
  onClick,
}: {
  generating: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="text"
      size="xs"
      onClick={() => {
        if (!generating) onClick();
      }}
      loading={generating}
      icon={<Sparkles size={13} />}
      className="post-editor-ai-button"
      aria-label={label}
      title={label}
    >
      {m.editor_ai_generate()}
    </Button>
  );
}

import { ORPCError } from "@orpc/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FuwariModal } from "@/components/ui/fuwari-modal";
import { Switch } from "@/components/ui/switch";
import { m } from "@/paraglide/messages";
import { orpc, orpcClient } from "@/lib/orpc";
import { toast } from "@/lib/toast";
import { selectAiBatchTargets } from "./selection";
import "./ai-batch-dialog.css";

interface AiBatchDialogProps {
  open: boolean;
  onClose: () => void;
}

type FatalReason = "not_configured" | "failed";

type RunState =
  | { status: "idle" }
  | {
      status: "running";
      completed: number;
      total: number;
      currentTitle: string;
      summaryUpdated: number;
      tagsUpdated: number;
      categoryUpdated: number;
      published: number;
      publishFailed: number;
      failed: number;
      stopRequested: boolean;
    }
  | {
      status: "done";
      completed: number;
      total: number;
      summaryUpdated: number;
      tagsUpdated: number;
      categoryUpdated: number;
      published: number;
      publishFailed: number;
      failed: number;
      stopped: boolean;
      fatal: FatalReason | null;
    };

/**
 * 「AI 批量生成」: walks every post in turn and asks Workers AI for a summary
 * and tags. Existing fields are only overwritten when the matching switch is
 * on; otherwise only missing summaries or tags are filled in.
 */
export function AiBatchDialog({ open, onClose }: AiBatchDialogProps) {
  const queryClient = useQueryClient();
  const [regenerateSummary, setRegenerateSummary] = useState(false);
  const [regenerateTags, setRegenerateTags] = useState(false);
  const [regenerateCategory, setRegenerateCategory] = useState(false);
  const [run, setRun] = useState<RunState>({ status: "idle" });
  const stopRequestedRef = useRef(false);

  const targets = useQuery({
    ...orpc.posts.admin.aiTargets.queryOptions(),
    enabled: open,
    gcTime: 0,
  });

  useEffect(() => {
    if (open) setRun({ status: "idle" });
  }, [open]);
  useEffect(
    () => () => {
      stopRequestedRef.current = true;
    },
    [],
  );

  const running = run.status === "running";
  const done = run.status === "done";
  const data = targets.data;
  const pendingPosts = selectAiBatchTargets(
    data?.posts ?? [],
    regenerateSummary,
    regenerateTags,
    regenerateCategory,
  );
  const canStart =
    !!data && !targets.isFetching && pendingPosts.length > 0 && !running;

  const requestStop = () => {
    stopRequestedRef.current = true;
    setRun((current) =>
      current.status === "running"
        ? { ...current, stopRequested: true }
        : current,
    );
  };

  const start = async () => {
    if (!data || running) return;
    const queue = selectAiBatchTargets(
      data.posts,
      regenerateSummary,
      regenerateTags,
      regenerateCategory,
    );
    if (queue.length === 0) return;

    const wantSummary = regenerateSummary;
    const wantTags = regenerateTags;
    const wantCategory = regenerateCategory;
    stopRequestedRef.current = false;
    setRun({
      status: "running",
      completed: 0,
      total: queue.length,
      currentTitle: queue[0]?.title ?? "",
      summaryUpdated: 0,
      tagsUpdated: 0,
      categoryUpdated: 0,
      published: 0,
      publishFailed: 0,
      failed: 0,
      stopRequested: false,
    });

    let summaryUpdated = 0;
    let tagsUpdated = 0;
    let categoryUpdated = 0;
    let published = 0;
    let publishFailed = 0;
    let failed = 0;
    let consecutiveFailures = 0;
    let completed = 0;
    let fatal: FatalReason | null = null;
    const updatedIds: Array<number> = [];

    for (let index = 0; index < queue.length; index += 1) {
      if (stopRequestedRef.current) break;
      const item = queue[index]!;
      setRun((current) =>
        current.status === "running"
          ? { ...current, currentTitle: item.title }
          : current,
      );
      try {
        const result = await orpcClient.posts.admin.aiEnrich({
          id: item.id,
          regenerateSummary: wantSummary,
          regenerateTags: wantTags,
          regenerateCategory: wantCategory,
        });
        if (result.summaryUpdated) summaryUpdated += 1;
        if (result.tagsUpdated) tagsUpdated += 1;
        if (result.categoryUpdated) categoryUpdated += 1;
        if (result.published) published += 1;
        if (result.publishFailed) publishFailed += 1;
        if (
          result.summaryUpdated ||
          result.tagsUpdated ||
          result.categoryUpdated
        ) {
          updatedIds.push(item.id);
        }
        consecutiveFailures = 0;
      } catch (error) {
        if (error instanceof ORPCError && error.code === "AI_NOT_CONFIGURED") {
          fatal = "not_configured";
          break;
        }
        failed += 1;
        consecutiveFailures += 1;
        if (consecutiveFailures >= 3) {
          fatal = "failed";
          break;
        }
      }
      completed = index + 1;
      setRun((current) =>
        current.status === "running"
          ? {
              ...current,
              completed,
              summaryUpdated,
              tagsUpdated,
              categoryUpdated,
              published,
              publishFailed,
              failed,
            }
          : current,
      );
    }

    const stopped = completed < queue.length || fatal !== null;
    const invalidations = [
      queryClient.invalidateQueries({ queryKey: orpc.posts.admin.list.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.posts.list.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.dashboard.key() }),
      queryClient.invalidateQueries({ queryKey: orpc.tags.key() }),
      queryClient.invalidateQueries({
        queryKey: orpc.posts.admin.aiTargets.key(),
      }),
      ...updatedIds.map((id) =>
        queryClient.invalidateQueries({
          queryKey: orpc.posts.admin.get.key({ input: { id } }),
        }),
      ),
    ];
    await Promise.all(invalidations);

    setRun({
      status: "done",
      completed,
      total: queue.length,
      summaryUpdated,
      tagsUpdated,
      categoryUpdated,
      published,
      publishFailed,
      failed,
      stopped,
      fatal,
    });

    if (fatal === "not_configured") {
      toast.error(m.editor_ai_not_configured());
    } else if (fatal === "failed") {
      toast.error(m.ai_batch_error_title(), {
        description: m.ai_batch_error_failed(),
      });
    } else if (
      summaryUpdated + tagsUpdated + categoryUpdated === 0 &&
      failed === 0
    ) {
      toast.info(m.ai_batch_toast_none());
    } else if (failed > 0) {
      toast.info(m.ai_batch_toast_partial({ failed }));
    } else {
      toast.success(m.ai_batch_toast_done(), {
        description: m.ai_batch_toast_done_desc({
          summaries: summaryUpdated,
          tags: tagsUpdated,
          categories: categoryUpdated,
          published,
        }),
      });
    }
  };

  const progressPercent =
    run.status === "running" && run.total > 0
      ? Math.round((run.completed / run.total) * 100)
      : done && run.total > 0
        ? Math.round((run.completed / run.total) * 100)
        : 0;

  return (
    <FuwariModal
      open={open}
      onClose={onClose}
      title={m.ai_batch_title()}
      className="fuwari-modal-wide"
      busy={running}
    >
      <div className="ai-batch">
        <p className="ai-batch-desc">{m.ai_batch_description()}</p>

        {targets.isPending ? (
          <p className="ai-batch-muted">{m.ai_batch_loading()}</p>
        ) : targets.isError ? (
          <div className="ai-batch-error-box" role="alert">
            <p>{m.ai_batch_targets_failed()}</p>
            <Button
              variant="plain"
              size="xs"
              onClick={() => void targets.refetch()}
            >
              {m.account_retry()}
            </Button>
          </div>
        ) : (
          <>
            <p className="ai-batch-overview">
              {m.ai_batch_overview({
                total: data?.total ?? 0,
                withSummary: data?.withSummary ?? 0,
                withTags: data?.withTags ?? 0,
                withCategory: data?.withCategory ?? 0,
              })}
            </p>

            {data && data.total > 0 ? (
              <div className="ai-batch-options">
                <div className="ai-batch-option">
                  <Switch
                    checked={regenerateSummary}
                    onCheckedChange={setRegenerateSummary}
                    disabled={running}
                    label={m.ai_batch_regenerate_summary()}
                  />
                  <p className="ai-batch-option-desc">
                    {m.ai_batch_regenerate_summary_desc()}
                  </p>
                </div>
                <div className="ai-batch-option">
                  <Switch
                    checked={regenerateTags}
                    onCheckedChange={setRegenerateTags}
                    disabled={running}
                    label={m.ai_batch_regenerate_tags()}
                  />
                  <p className="ai-batch-option-desc">
                    {m.ai_batch_regenerate_tags_desc()}
                  </p>
                </div>
                <div className="ai-batch-option">
                  <Switch
                    checked={regenerateCategory}
                    onCheckedChange={setRegenerateCategory}
                    disabled={running}
                    label={m.ai_batch_regenerate_category()}
                  />
                  <p className="ai-batch-option-desc">
                    {m.ai_batch_regenerate_category_desc()}
                  </p>
                </div>
                <p className="ai-batch-pending">
                  {pendingPosts.length > 0
                    ? m.ai_batch_pending({ count: pendingPosts.length })
                    : m.ai_batch_nothing()}
                </p>
              </div>
            ) : (
              <p className="ai-batch-muted">{m.ai_batch_empty()}</p>
            )}
          </>
        )}

        {(running || done) && run.total > 0 ? (
          <div className="ai-batch-progress" role="status" aria-live="polite">
            <div
              className="ai-batch-progress-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPercent}
              aria-label={m.ai_batch_progress_label()}
            >
              <div
                className="ai-batch-progress-fill"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            {running ? (
              <>
                <p className="ai-batch-progress-title">
                  {m.ai_batch_progress({
                    current: Math.min(run.completed + 1, run.total),
                    total: run.total,
                    title: run.currentTitle,
                  })}
                </p>
                <p className="ai-batch-muted">
                  {m.ai_batch_progress_stats({
                    summaries: run.summaryUpdated,
                    tags: run.tagsUpdated,
                    categories: run.categoryUpdated,
                    failed: run.failed,
                  })}
                </p>
              </>
            ) : (
              <>
                <p className="ai-batch-progress-title">
                  {run.fatal === "not_configured"
                    ? m.editor_ai_not_configured()
                    : run.fatal === "failed"
                      ? m.ai_batch_error_failed()
                      : run.stopped
                        ? m.ai_batch_stopped()
                        : m.ai_batch_finished()}
                </p>
                <p className="ai-batch-muted">
                  {m.ai_batch_progress_stats({
                    summaries: run.summaryUpdated,
                    tags: run.tagsUpdated,
                    categories: run.categoryUpdated,
                    failed: run.failed,
                  })}
                </p>
                {run.summaryUpdated + run.tagsUpdated + run.categoryUpdated >
                0 ? (
                  <p className="ai-batch-hint">{m.ai_batch_publish_hint()}</p>
                ) : null}
                {run.publishFailed > 0 ? (
                  <p className="ai-batch-error-box" role="alert">
                    {m.ai_batch_publish_failed({ failed: run.publishFailed })}
                  </p>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        <div className="ai-batch-actions">
          {running ? (
            <Button
              variant="plain"
              size="sm"
              onClick={requestStop}
              disabled={run.stopRequested}
            >
              {run.stopRequested ? m.ai_batch_stopping() : m.ai_batch_stop()}
            </Button>
          ) : done ? (
            <Button variant="primary" size="sm" onClick={onClose}>
              {m.ai_batch_close()}
            </Button>
          ) : (
            <>
              <Button variant="plain" size="sm" onClick={onClose}>
                {m.ai_batch_cancel()}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Sparkles size={15} />}
                onClick={() => void start()}
                disabled={!canStart}
              >
                {m.ai_batch_start()}
              </Button>
            </>
          )}
        </div>
      </div>
    </FuwariModal>
  );
}

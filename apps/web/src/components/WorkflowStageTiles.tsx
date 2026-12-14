import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Layers, RefreshCw } from 'lucide-react';
import { workflowService } from '../services/api/workflow.service';
import {
  WORKFLOW_STAGES,
  WORKFLOW_STAGE_LABELS,
  WORKFLOW_STAGE_TONES,
  apiErrorStatus,
  type StageSummary,
  type WorkflowStage,
} from '../services/workflow';

interface WorkflowStageTilesProps {
  onOpenStage?: (stage: WorkflowStage) => void;
  onOpenTroubleGate?: () => void;
}

export function WorkflowStageTiles({ onOpenStage, onOpenTroubleGate }: WorkflowStageTilesProps) {
  const [summary, setSummary] = useState<StageSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setLoading(true);
    setError('');
    try {
      const next = await workflowService.getStageSummary(current.signal);
      if (!current.signal.aborted) setSummary(next);
    } catch (err) {
      if (current.signal.aborted) return;
      if (apiErrorStatus(err) === 403) setForbidden(true);
      else setError(err instanceof Error && err.message ? err.message : 'Không tải được số liệu luồng container.');
    } finally {
      if (!current.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [load]);

  if (forbidden) return null;

  const countText = (value: number | undefined) => (loading && !summary ? '…' : String(value ?? 0));

  return (
    <section
      aria-labelledby="workflow-stage-tiles-title"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 id="workflow-stage-tiles-title" className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <Layers className="h-4 w-4 text-blue-600" aria-hidden="true" />
          Luồng container theo giai đoạn
        </h3>
        <button
          type="button"
          aria-label="Tải lại số liệu luồng container"
          disabled={loading}
          onClick={() => void load()}
          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="font-semibold underline">
            Thử lại
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
          {WORKFLOW_STAGES.map((stage) => (
            <button
              key={stage}
              type="button"
              data-testid={`stage-tile-${stage}`}
              aria-label={`${WORKFLOW_STAGE_LABELS[stage]}: ${countText(summary?.counts[stage])} container`}
              disabled={!onOpenStage}
              onClick={() => onOpenStage?.(stage)}
              className={`flex flex-col items-start gap-1 rounded-lg border px-3 py-2 text-left transition hover:shadow-sm disabled:cursor-default disabled:hover:shadow-none ${WORKFLOW_STAGE_TONES[stage]}`}
            >
              <span className="text-[11px] font-semibold">{WORKFLOW_STAGE_LABELS[stage]}</span>
              <span className="text-xl font-bold">{countText(summary?.counts[stage])}</span>
            </button>
          ))}
          <button
            type="button"
            data-testid="stage-tile-TROUBLE"
            aria-label={`Sự cố mở: ${countText(summary?.openTroubleCases)}`}
            disabled={!onOpenTroubleGate}
            onClick={() => onOpenTroubleGate?.()}
            className="flex flex-col items-start gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-left text-red-700 transition hover:shadow-sm disabled:cursor-default disabled:hover:shadow-none"
          >
            <span className="flex items-center gap-1 text-[11px] font-semibold">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              Sự cố mở
            </span>
            <span className="text-xl font-bold">{countText(summary?.openTroubleCases)}</span>
          </button>
        </div>
      )}
    </section>
  );
}

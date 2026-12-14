import { WORKFLOW_STAGE_LABELS, WORKFLOW_STAGE_TONES, toWorkflowStage } from '../services/workflow';

interface WorkflowStageChipProps {
  stage?: string | null;
  hasOpenTroubleCase?: boolean;
  size?: 'sm' | 'md';
}

export function WorkflowStageChip({ stage, hasOpenTroubleCase = false, size = 'sm' }: WorkflowStageChipProps) {
  const known = toWorkflowStage(stage);
  if (!known) return null;
  const label = WORKFLOW_STAGE_LABELS[known];
  const sizing = size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[11px]';
  return (
    <span
      data-testid="workflow-stage-chip"
      data-stage={known}
      title={hasOpenTroubleCase ? `${label} – có sự cố chốt chặn đang mở` : label}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border font-semibold ${sizing} ${WORKFLOW_STAGE_TONES[known]}`}
    >
      {hasOpenTroubleCase ? (
        <span data-testid="workflow-stage-alert" aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-red-500" />
      ) : null}
      {label}
      {hasOpenTroubleCase ? <span className="sr-only"> – có sự cố mở</span> : null}
    </span>
  );
}

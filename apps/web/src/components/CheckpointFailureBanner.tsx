import { AlertTriangle, ExternalLink, RotateCw } from 'lucide-react';
import { makeDestination } from '../navigation';
import { CHECKPOINT_STAGE_LABELS, checkpointLabel, type CheckpointFailure } from '../services/workflow';

interface CheckpointFailureBannerProps {
  failure: CheckpointFailure;
  visitId?: string;
  onRetry?: () => void;
  retrying?: boolean;
  showTroubleGateLink?: boolean;
}

export function CheckpointFailureBanner({
  failure,
  visitId,
  onRetry,
  retrying = false,
  showTroubleGateLink = true,
}: CheckpointFailureBannerProps) {
  const title = `Bị chặn tại chốt ${CHECKPOINT_STAGE_LABELS[failure.stage]}`;
  const hasOverridable = failure.failures.some((item) => item.overridable);
  return (
    <div
      role="alert"
      data-testid="checkpoint-failure-banner"
      className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-bold">{title}</p>
          {failure.message && failure.message !== title ? <p className="text-amber-800">{failure.message}</p> : null}
          <p className="text-xs text-amber-700">
            {hasOverridable
              ? 'Xe chưa được qua cổng. Lý do có thể duyệt vượt đã được chuyển cho quản lý tại Cổng sự cố; lý do cần xử lý gốc phải được gỡ trước.'
              : 'Xe chưa được qua cổng. Cần xử lý nguyên nhân gốc trước khi gửi lại.'}
          </p>
        </div>
      </div>

      <ul className="space-y-1.5">
        {failure.failures.map((item) => {
          const label = checkpointLabel(item.code);
          return (
            <li
              key={item.code}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2"
            >
              <div className="min-w-0">
                <p className="font-semibold text-slate-800">{label}</p>
                {item.message && item.message !== label ? <p className="text-xs text-slate-600">{item.message}</p> : null}
              </div>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                  item.overridable ? 'bg-violet-100 text-violet-700' : 'bg-red-100 text-red-700'
                }`}
              >
                {item.overridable ? 'Chờ quản lý duyệt vượt' : 'Cần xử lý gốc'}
              </span>
            </li>
          );
        })}
      </ul>

      {(showTroubleGateLink && visitId) || onRetry ? (
        <div className="flex flex-wrap gap-2">
          {showTroubleGateLink && visitId ? (
            <a
              href={makeDestination('trouble-gate', undefined, { visitId })}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Mở Cổng sự cố
            </a>
          ) : null}
          {onRetry ? (
            <button
              type="button"
              disabled={retrying}
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <RotateCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
              {retrying ? 'Đang gửi lại…' : 'Thử lại'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

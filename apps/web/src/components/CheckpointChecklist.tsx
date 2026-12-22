import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, MinusCircle, RefreshCw, RotateCw, ShieldCheck, XCircle } from 'lucide-react';
import { troubleGateService } from '../services/api/trouble-gate.service';
import { workflowService } from '../services/api/workflow.service';
import {
  CHECKPOINT_STAGES,
  CHECKPOINT_STAGE_LABELS,
  CHECKPOINT_STATUS_LABELS,
  checkpointLabel,
  workflowErrorMessage,
  type AppointmentSummary,
  type CheckpointStatus,
  type ReleaseOrderSummary,
  type VisitWorkflow,
} from '../services/workflow';
import { WorkflowStageChip } from './WorkflowStageChip';
import { APPOINTMENT_STATUS_LABELS } from './gate-scheduling/appointments-table';
import { RELEASE_ORDER_STATUS_LABELS } from './release-orders/release-orders-table';

const STATUS_ICON: Record<CheckpointStatus, typeof CheckCircle2> = {
  PASS: CheckCircle2,
  FAIL: XCircle,
  OVERRIDDEN: ShieldCheck,
  SKIPPED: MinusCircle,
};

const STATUS_TONE: Record<CheckpointStatus, string> = {
  PASS: 'text-emerald-600',
  FAIL: 'text-red-600',
  OVERRIDDEN: 'text-violet-600',
  SKIPPED: 'text-slate-400',
};

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('vi-VN');
}

export function appointmentText(appointment: AppointmentSummary | null): string {
  if (!appointment) return 'Chưa có';
  const plate = appointment.plateNumber ? ` · ${appointment.plateNumber}` : '';
  const status = APPOINTMENT_STATUS_LABELS[appointment.status as keyof typeof APPOINTMENT_STATUS_LABELS] ?? appointment.status;
  return `${formatDateTime(appointment.slotStart)} · ${status}${plate}`;
}

export function releaseOrderText(releaseOrder: ReleaseOrderSummary | null): string {
  if (!releaseOrder) return 'Chưa có';
  const status = RELEASE_ORDER_STATUS_LABELS[releaseOrder.status as keyof typeof RELEASE_ORDER_STATUS_LABELS] ?? releaseOrder.status;
  return `${releaseOrder.referenceNumber ?? releaseOrder.id} · ${status}`;
}

interface CheckpointChecklistProps {
  visitId: string;
  canRecheck: boolean;
}

export function CheckpointChecklist({ visitId, canRecheck }: CheckpointChecklistProps) {
  const [workflow, setWorkflow] = useState<VisitWorkflow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rechecking, setRechecking] = useState(false);
  const ticket = useRef(0);

  const load = useCallback(async () => {
    const current = ++ticket.current;
    setLoading(true);
    setError('');
    try {
      const next = await workflowService.getVisitWorkflow(visitId);
      if (current === ticket.current) setWorkflow(next);
    } catch (err) {
      if (current === ticket.current) setError(workflowErrorMessage(err, 'Không tải được chốt chặn của container.'));
    } finally {
      if (current === ticket.current) setLoading(false);
    }
  }, [visitId]);

  useEffect(() => {
    setWorkflow(null);
    setNotice('');
    void load();
    return () => {
      ticket.current += 1;
    };
  }, [load]);

  const openCases = workflow ? workflow.troubleCases.filter((item) => item.status === 'OPEN') : [];

  const recheck = async () => {
    if (openCases.length === 0) return;
    setRechecking(true);
    setError('');
    setNotice('');
    const results = await Promise.allSettled(openCases.map((item) => troubleGateService.recheckCase(item.id)));
    const rejected = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
    const resolved = results.filter((result) => result.status === 'fulfilled' && result.value.status === 'RESOLVED').length;
    await load();
    setRechecking(false);
    if (rejected.length > 0) setError(workflowErrorMessage(rejected[0]?.reason, 'Không kiểm tra lại được chốt chặn.'));
    setNotice(`Kiểm tra lại ${results.length} sự cố: ${resolved} đã đạt, ${results.length - resolved - rejected.length} vẫn bị chặn.`);
  };

  if (loading && !workflow) {
    return <div className="py-6 text-center text-slate-400">Đang tải chốt chặn…</div>;
  }

  if (!workflow) {
    return (
      <div role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">
        <p>{error || 'Không tải được chốt chặn của container.'}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded border border-red-300 bg-white px-2 py-1 font-semibold hover:bg-red-50"
        >
          Thử lại
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="checkpoint-checklist">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-600">Giai đoạn</span>
          {workflow.stage ? (
            <WorkflowStageChip stage={workflow.stage} hasOpenTroubleCase={workflow.hasOpenTroubleCase} />
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {canRecheck && openCases.length > 0 ? (
            <button
              type="button"
              disabled={rechecking}
              onClick={() => void recheck()}
              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
            >
              <RotateCw className={`h-3 w-3 ${rechecking ? 'animate-spin' : ''}`} aria-hidden="true" />
              {rechecking ? 'Đang kiểm tra…' : 'Kiểm tra lại'}
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Tải lại chốt chặn"
            disabled={loading}
            onClick={() => void load()}
            className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {notice ? (
        <p className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-emerald-700">{notice}</p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded border border-red-200 bg-red-50 px-2 py-1.5 text-red-700">
          {error}
        </p>
      ) : null}

      {CHECKPOINT_STAGES.map((stage) => {
        const results = workflow.checkpoints[stage];
        return (
          <section key={stage} className="rounded-lg border border-slate-200">
            <h4 className="border-b border-slate-100 bg-slate-50 px-2 py-1.5 font-bold text-slate-700">
              {CHECKPOINT_STAGE_LABELS[stage]}
            </h4>
            {results.length === 0 ? (
              <p className="px-2 py-2 text-slate-400">Không có chốt nào áp dụng.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {results.map((result) => {
                  const Icon = STATUS_ICON[result.status];
                  const troubleCase = result.troubleCaseId
                    ? workflow.troubleCases.find((item) => item.id === result.troubleCaseId)
                    : undefined;
                  return (
                    <li key={`${stage}-${result.code}`} className="flex gap-2 px-2 py-2">
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${STATUS_TONE[result.status]}`} aria-hidden="true" />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-semibold text-slate-800">{checkpointLabel(result.code)}</span>
                          <span className={`font-semibold ${STATUS_TONE[result.status]}`}>
                            {`· ${CHECKPOINT_STATUS_LABELS[result.status]}`}
                          </span>
                          {result.status === 'FAIL' && !result.overridable ? (
                            <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                              Cần xử lý gốc
                            </span>
                          ) : null}
                        </div>
                        {result.message ? <p className="text-slate-500">{result.message}</p> : null}
                        {troubleCase?.status === 'OVERRIDDEN' && troubleCase.overrideReason ? (
                          <p className="text-violet-700">
                            {`Duyệt vượt bởi ${troubleCase.overriddenBy?.fullName ?? 'quản lý'} lúc ${formatDateTime(troubleCase.overriddenAt)}: ${troubleCase.overrideReason}`}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border border-slate-200 p-2">
        <dt className="text-slate-500">Lịch hẹn vào</dt>
        <dd className="text-slate-800">{appointmentText(workflow.appointments.in)}</dd>
        <dt className="text-slate-500">Lịch hẹn ra</dt>
        <dd className="text-slate-800">{appointmentText(workflow.appointments.out)}</dd>
        <dt className="text-slate-500">Lệnh xuất hàng</dt>
        <dd className="text-slate-800">
          {releaseOrderText(workflow.releaseOrder)}
        </dd>
        <dt className="text-slate-500">Lệnh công việc mở</dt>
        <dd className="text-slate-800">
          {workflow.openWorkInstructions.length === 0
            ? 'Không có'
            : workflow.openWorkInstructions.map((item) => item.wiType).join(', ')}
        </dd>
      </dl>
    </div>
  );
}

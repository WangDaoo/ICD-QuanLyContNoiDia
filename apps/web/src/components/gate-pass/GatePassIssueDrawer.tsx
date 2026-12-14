import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { gatePassRowFromPass, type GatePassRow } from '../../services/mappers/gate-pass-row.mapper';
import type { CommandResult } from '../../services/api/operation';
import { canAccessWebTab, hasWebPermission } from '../../services/permissions';
import { parseCheckpointFailure } from '../../services/workflow';
import { CheckpointFailureBanner } from '../CheckpointFailureBanner';
import { RowDrawer } from '../data-table/RowDrawer';
import { ReadinessNotice } from '../ReadinessNotice';
import { useBackendReadiness } from '../useBackendReadiness';
import { CommandNotice, useCommandAction } from '../useCommandAction';
import { FormErrors, useFormValidation } from '../useFormValidation';
import { findIssuableVisit, issuableVisits, normalizeNumber } from './find-issuable-visit';

export interface ReceiverValues {
  vehiclePlate: string;
  receiverName: string;
  receiverIdNumber: string;
}

const EMPTY_RECEIVER: ReceiverValues = { vehiclePlate: '', receiverName: '', receiverIdNumber: '' };

const LABEL = 'mb-1 block font-semibold text-slate-700';
const INPUT = 'w-full rounded border border-slate-300 px-3 py-2';

type FieldProps = ReturnType<typeof useFormValidation>['props'];

/** Trim and upper-case plate, trim names. */
export function buildIssuePayload(visitId: string, receiver: ReceiverValues) {
  return {
    visitId,
    vehiclePlate: receiver.vehiclePlate.trim().toUpperCase(),
    receiverName: receiver.receiverName.trim(),
    receiverIdNumber: receiver.receiverIdNumber.trim(),
  };
}

/** Build the success message for onIssued, appending a refresh warning when needed. */
export function issuedNotice(
  result: Pick<CommandResult, 'message' | 'gatePass' | 'refreshStatus'>,
  containerNumber: string,
): string {
  const primary = result.gatePass?.id
    ? `Đã cấp phiếu ${result.gatePass.code} cho container ${containerNumber}.`
    : result.message;
  if (result.refreshStatus === 'failed' && result.gatePass?.id) {
    return `${primary} ${result.message}`;
  }
  return primary;
}

/** Same ids and labels as the old issue form, with the `IssueGatePassDto` length limits. */
export function GatePassReceiverFields({
  values,
  onChange,
  fieldProps,
}: {
  values: ReceiverValues;
  onChange: (next: ReceiverValues) => void;
  fieldProps: FieldProps;
}) {
  const set = (key: keyof ReceiverValues) => (event: React.ChangeEvent<HTMLInputElement>) =>
    onChange({ ...values, [key]: event.target.value });
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="gate-pass-receiver-vehicle-plate" className={LABEL}>
          Biển số xe nhận hàng*
        </label>
        <input
          id="gate-pass-receiver-vehicle-plate"
          {...fieldProps('gate-pass-receiver-vehicle-plate')}
          type="text"
          required
          maxLength={50}
          value={values.vehiclePlate}
          aria-label="Biển số xe nhận hàng"
          onChange={set('vehiclePlate')}
          className={`${INPUT} font-mono uppercase`}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="gate-pass-receiver-name" className={LABEL}>
            Tên tài xế / Người nhận*
          </label>
          <input
            id="gate-pass-receiver-name"
            {...fieldProps('gate-pass-receiver-name')}
            type="text"
            required
            maxLength={100}
            value={values.receiverName}
            aria-label="Tên tài xế / Người nhận"
            onChange={set('receiverName')}
            className={INPUT}
          />
        </div>
        <div>
          <label htmlFor="gate-pass-receiver-cccd" className={LABEL}>
            Số CMND / CCCD*
          </label>
          <input
            id="gate-pass-receiver-cccd"
            {...fieldProps('gate-pass-receiver-cccd')}
            type="text"
            required
            maxLength={50}
            value={values.receiverIdNumber}
            aria-label="Số CMND / CCCD"
            onChange={set('receiverIdNumber')}
            className={INPUT}
          />
        </div>
      </div>
    </div>
  );
}

export interface GatePassIssueDrawerProps {
  /** `targetVisitId` from navigation: pre-fills that visit's container number. */
  initialVisitId?: string;
  /** `?containerNumber=` of the table: pre-fills the input when no visit is targeted. */
  initialContainerNumber?: string;
  onClose: () => void;
  /** `row` is null when the API answered success without the pass body. */
  onIssued: (row: GatePassRow | null, message: string) => void;
}

const CONTAINER_ERROR_ID = 'gate-pass-container-error';

export function GatePassIssueDrawer({
  initialVisitId,
  initialContainerNumber = '',
  onClose,
  onIssued,
}: GatePassIssueDrawerProps) {
  const { currentUser, containerVisits, createGatePass } = useApp();
  const [containerInput, setContainerInput] = useState(
    () => containerVisits.find((item) => item.id === initialVisitId)?.containerNumber ?? initialContainerNumber,
  );
  const [containerBlurred, setContainerBlurred] = useState(false);
  const [receiver, setReceiver] = useState<ReceiverValues>(EMPTY_RECEIVER);
  const candidates = useMemo(() => issuableVisits(containerVisits), [containerVisits]);
  const lookup = useMemo(
    () => findIssuableVisit(containerVisits, containerInput),
    [containerVisits, containerInput],
  );
  const visit = lookup.visit;
  const visitId = visit?.id ?? null;
  const evaluation = useBackendReadiness(visitId);
  const validation = useFormValidation();
  const action = useCommandAction();
  const canCreate = hasWebPermission(currentUser, 'gate_pass.create');
  const ready = evaluation.status === 'ready';
  const checkpointFailure = parseCheckpointFailure(action.notice?.error);

  // Remember the last visit that reached 'ready' so we can keep the receiver fields
  // mounted during a re-check of that same visit (e.g. after a failed submit).
  const [lastReadyVisitId, setLastReadyVisitId] = useState<string | null>(null);
  useEffect(() => {
    if (ready && visitId) setLastReadyVisitId(visitId);
  }, [ready, visitId]);
  const isReCheckingKnownVisit = evaluation.status === 'checking' && lastReadyVisitId === visitId;
  const showReceiverFields = ready || isReCheckingKnownVisit;

  // Show the lookup error only once the normalised input reaches ISO 6346 length (11)
  // or after the user has blurred the field, to avoid interrupting on every keystroke.
  const normalised = normalizeNumber(containerInput);
  const showContainerError = !!lookup.message && (containerBlurred || normalised.length >= 11);

  // Merge form-validation aria with container-lookup aria.
  const valProps = validation.props('gate-pass-issue-container');
  const containerAriaInvalid = valProps['aria-invalid'] || showContainerError;
  const containerAriaDescribedby =
    [valProps['aria-describedby'], showContainerError ? CONTAINER_ERROR_ID : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

  const datalistOptions = useMemo(
    () =>
      candidates.map((item) => (
        <option key={item.id} value={item.containerNumber}>
          {item.currentLocation ? `${item.consigneeName} (${item.currentLocation})` : item.consigneeName}
        </option>
      )),
    [candidates],
  );

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canCreate || !visit || !ready || action.isPending() || !validation.validate(event.currentTarget)) return;
    const issuedFor = visit;
    const result = await action.run(() => createGatePass(buildIssuePayload(issuedFor.id, receiver)));
    if (!result?.success) {
      evaluation.retryReadiness();
      return;
    }
    onIssued(
      result.gatePass ? gatePassRowFromPass(result.gatePass) : null,
      issuedNotice(result, issuedFor.containerNumber),
    );
  };

  return (
    <RowDrawer title="Cấp phiếu ra cổng" onClose={onClose} pending={action.pending}>
      <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4 text-sm">
        <p className="text-slate-500">
          Nhập số container để kiểm tra hồ sơ, thanh toán và lệnh giữ từ backend trước khi phát hành.
        </p>
        <FormErrors errors={validation.errors} />
        {checkpointFailure ? (
          <CheckpointFailureBanner
            failure={checkpointFailure}
            visitId={visit?.id}
            showTroubleGateLink={canAccessWebTab(currentUser, 'trouble-gate')}
          />
        ) : (
          <CommandNotice notice={action.notice} />
        )}
        <fieldset disabled={action.pending} className="space-y-4">
          <div>
            <label htmlFor="gate-pass-issue-container" className={LABEL}>
              Số container*
            </label>
            <input
              id="gate-pass-issue-container"
              type="text"
              required
              list="gate-pass-issuable-containers"
              autoComplete="off"
              autoFocus={!containerInput}
              value={containerInput}
              aria-label="Số container"
              aria-invalid={containerAriaInvalid}
              aria-describedby={containerAriaDescribedby}
              onChange={(event) => {
                setContainerInput(event.target.value);
                action.clear();
              }}
              onBlur={() => setContainerBlurred(true)}
              className={`${INPUT} font-mono font-bold uppercase`}
            />
            <datalist id="gate-pass-issuable-containers">{datalistOptions}</datalist>
            {showContainerError && (
              <p id={CONTAINER_ERROR_ID} aria-live="polite" className="mt-1 text-rose-700">
                {lookup.message}
              </p>
            )}
            {candidates.length === 0 && (
              <p className="mt-1 text-amber-800">Chưa có container trong bãi để kiểm tra.</p>
            )}
          </div>

          <ReadinessNotice evaluation={evaluation} />

          {showReceiverFields && (
            <GatePassReceiverFields values={receiver} onChange={setReceiver} fieldProps={validation.props} />
          )}
        </fieldset>
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            disabled={action.pending}
            onClick={onClose}
            className="rounded border border-slate-300 px-4 py-2 text-slate-700"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={action.pending || !ready || !canCreate}
            className="rounded bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Phát hành &amp; Sinh mã QR
          </button>
        </div>
      </form>
    </RowDrawer>
  );
}

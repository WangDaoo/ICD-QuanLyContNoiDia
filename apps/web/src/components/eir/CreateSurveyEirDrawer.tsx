import React, { useState } from 'react';
import { containersService } from '../../services/api/containers.service';
import { eirService, type EirDetail } from '../../services/api/eir.service';
import { asEnum } from '../../services/mappers/api-response.mapper';
import {
  EIR_CONDITION_CODES,
  EIR_SEAL_STATUSES,
  normalizeContainerNumber,
} from '../../services/mappers/eir-row.mapper';
import { RowDrawer } from '../data-table/RowDrawer';
import { toTableError } from '../data-table/table-query';
import { CONDITION_LABELS, SEAL_STATUS_LABELS } from './eir-labels';
import {
  EMPTY_SURVEY_FORM,
  NOTES_MAX,
  SEAL_NUMBER_MAX,
  SURVEY_VISIT_NOT_FOUND,
  pickSurveyVisitId,
  surveyFormError,
  toSurveyPayload,
  type SurveyEirForm,
} from './survey-eir-form';

const FORM_ID = 'survey-eir-form';
const LABEL = 'block text-sm font-medium text-slate-700';
const FIELD = 'mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm';
/** Visits returned by one `contains` search; an exact number is almost always on the first page. */
const LOOKUP_PAGE_SIZE = 20;

export interface CreateSurveyEirDrawerProps {
  onClose: () => void;
  onCreated: (detail: EirDetail) => void;
}

export function CreateSurveyEirDrawer({ onClose, onCreated }: CreateSurveyEirDrawerProps) {
  const [form, setForm] = useState<SurveyEirForm>(EMPTY_SURVEY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const update = (patch: Partial<SurveyEirForm>) => setForm((previous) => ({ ...previous, ...patch }));

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const invalid = surveyFormError(form);
    if (invalid) {
      setError(invalid);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const containerNumber = normalizeContainerNumber(form.containerNumber);
      const page = await containersService.findAll({ search: containerNumber, pageSize: LOOKUP_PAGE_SIZE });
      const visitId = pickSurveyVisitId(page.data, containerNumber);
      if (!visitId) {
        setError(SURVEY_VISIT_NOT_FOUND);
        return;
      }
      onCreated(await eirService.createEir(toSurveyPayload(form, visitId)));
    } catch (reason) {
      setError(toTableError(reason).message);
    } finally {
      setPending(false);
    }
  };

  const footer = (
    <div className="flex justify-end gap-2">
      <button
        type="button"
        onClick={onClose}
        disabled={pending}
        className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
      >
        Huỷ
      </button>
      <button
        type="submit"
        form={FORM_ID}
        disabled={pending}
        className="rounded bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
      >
        {pending ? 'Đang lưu…' : 'Lập biên bản'}
      </button>
    </div>
  );

  return (
    <RowDrawer title="Lập biên bản giám định" onClose={onClose} pending={pending} footer={footer}>
      <form id={FORM_ID} className="space-y-3" noValidate onSubmit={(event) => void submit(event)}>
        {error && (
          <p role="alert" className="rounded border border-rose-200 bg-rose-50 p-2 text-sm text-rose-700">
            {error}
          </p>
        )}
        <label className={LABEL}>
          Số container
          <input
            className={`${FIELD} font-mono uppercase`}
            value={form.containerNumber}
            maxLength={11}
            autoComplete="off"
            placeholder="VD: MSCU1234567"
            onChange={(event) => update({ containerNumber: normalizeContainerNumber(event.target.value) })}
          />
        </label>
        <label className={LABEL}>
          Tình trạng
          <select
            className={FIELD}
            value={form.conditionCode}
            onChange={(event) => update({ conditionCode: asEnum(event.target.value, EIR_CONDITION_CODES, 'SOUND') })}
          >
            {EIR_CONDITION_CODES.map((code) => (
              <option key={code} value={code}>
                {CONDITION_LABELS[code]}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          Trạng thái chì
          <select
            className={FIELD}
            value={form.sealStatus}
            onChange={(event) => update({ sealStatus: asEnum(event.target.value, EIR_SEAL_STATUSES, 'INTACT') })}
          >
            {EIR_SEAL_STATUSES.map((status) => (
              <option key={status} value={status}>
                {SEAL_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          Số chì
          <input
            className={`${FIELD} font-mono`}
            value={form.sealNumber}
            maxLength={SEAL_NUMBER_MAX}
            autoComplete="off"
            onChange={(event) => update({ sealNumber: event.target.value })}
          />
        </label>
        <label className={LABEL}>
          Ghi chú
          <textarea
            className={FIELD}
            rows={4}
            value={form.notes}
            maxLength={NOTES_MAX}
            onChange={(event) => update({ notes: event.target.value })}
          />
        </label>
        <p className="text-xs text-slate-500">Hư hỏng chi tiết được ghi từ ứng dụng di động khi giám định.</p>
      </form>
    </RowDrawer>
  );
}

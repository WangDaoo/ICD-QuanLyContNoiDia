import type { ContainerConditionCode, CreateEirPayload, SealStatus } from '../../services/api/eir.service';
import { normalizeContainerNumber } from '../../services/mappers/eir-row.mapper';
import type { ContainerVisit } from '../../types';

export interface SurveyEirForm {
  containerNumber: string;
  conditionCode: ContainerConditionCode;
  sealStatus: SealStatus;
  sealNumber: string;
  notes: string;
}

export const EMPTY_SURVEY_FORM: SurveyEirForm = {
  containerNumber: '',
  conditionCode: 'SOUND',
  sealStatus: 'INTACT',
  sealNumber: '',
  notes: '',
};

export const SURVEY_VISIT_NOT_FOUND = 'Không tìm thấy lượt container còn hiệu lực với số này.';
/** Same limits as `CreateEirDto` (sealNumber ≤ 50, overallNotes ≤ 2000). */
export const SEAL_NUMBER_MAX = 50;
export const NOTES_MAX = 2000;

const FULL_CONTAINER_NUMBER = /^[A-Z]{4}\d{7}$/;
const CLOSED_STATES: readonly ContainerVisit['state'][] = ['EXITED', 'CANCELLED'];

export function surveyFormError(form: SurveyEirForm): string | null {
  if (!FULL_CONTAINER_NUMBER.test(normalizeContainerNumber(form.containerNumber))) {
    return 'Nhập đủ số container (4 chữ + 7 số).';
  }
  if (form.sealNumber.trim().length > SEAL_NUMBER_MAX) return 'Số chì tối đa 50 ký tự.';
  if (form.notes.trim().length > NOTES_MAX) return 'Ghi chú tối đa 2.000 ký tự.';
  return null;
}

/** `GET /containers?search=` matches by `contains`; keep only the exact, still-open visit. */
export function pickSurveyVisitId(
  visits: readonly Pick<ContainerVisit, 'id' | 'containerNumber' | 'state'>[],
  containerNumber: string,
): string | null {
  const wanted = normalizeContainerNumber(containerNumber);
  const visit = visits.find(
    (item) => item.containerNumber.toUpperCase() === wanted && !CLOSED_STATES.includes(item.state),
  );
  return visit?.id ?? null;
}

export function toSurveyPayload(form: SurveyEirForm, containerVisitId: string): CreateEirPayload {
  const sealNumber = form.sealNumber.trim();
  const overallNotes = form.notes.trim();
  return {
    containerVisitId,
    eirType: 'SURVEY',
    conditionCode: form.conditionCode,
    sealStatus: form.sealStatus,
    ...(sealNumber ? { sealNumber } : {}),
    ...(overallNotes ? { overallNotes } : {}),
  };
}

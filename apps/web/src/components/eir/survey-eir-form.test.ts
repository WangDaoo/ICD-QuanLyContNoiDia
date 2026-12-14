import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ContainerVisit } from '../../types';
import { EMPTY_SURVEY_FORM, pickSurveyVisitId, surveyFormError, toSurveyPayload } from './survey-eir-form';

type VisitRef = Pick<ContainerVisit, 'id' | 'containerNumber' | 'state'>;

test('surveyFormError checks the container number and the field lengths', () => {
  assert.equal(surveyFormError({ ...EMPTY_SURVEY_FORM, containerNumber: 'MSCU12' }), 'Nhập đủ số container (4 chữ + 7 số).');
  assert.equal(surveyFormError({ ...EMPTY_SURVEY_FORM, containerNumber: 'mscu1234567' }), null);
  assert.equal(
    surveyFormError({ ...EMPTY_SURVEY_FORM, containerNumber: 'MSCU1234567', sealNumber: 'x'.repeat(51) }),
    'Số chì tối đa 50 ký tự.',
  );
  assert.equal(
    surveyFormError({ ...EMPTY_SURVEY_FORM, containerNumber: 'MSCU1234567', notes: 'x'.repeat(2001) }),
    'Ghi chú tối đa 2.000 ký tự.',
  );
});

test('pickSurveyVisitId takes the live visit with exactly that number', () => {
  const visits: VisitRef[] = [
    { id: 'old', containerNumber: 'MSCU1234567', state: 'EXITED' },
    { id: 'near', containerNumber: 'MSCU1234560', state: 'IN_YARD' },
    { id: 'live', containerNumber: 'mscu1234567', state: 'IN_YARD' },
  ];
  assert.equal(pickSurveyVisitId(visits, 'MSCU1234567'), 'live');
  assert.equal(pickSurveyVisitId(visits.slice(0, 2), 'MSCU1234567'), null);
  assert.equal(pickSurveyVisitId([{ id: 'x', containerNumber: 'MSCU1234567', state: 'CANCELLED' }], 'MSCU1234567'), null);
});

test('toSurveyPayload sends a SURVEY record and drops empty optional text', () => {
  assert.deepEqual(
    toSurveyPayload(
      { containerNumber: 'MSCU1234567', conditionCode: 'MINOR_DAMAGE', sealStatus: 'BROKEN', sealNumber: ' SL-9 ', notes: '  ' },
      'cv-1',
    ),
    { containerVisitId: 'cv-1', eirType: 'SURVEY', conditionCode: 'MINOR_DAMAGE', sealStatus: 'BROKEN', sealNumber: 'SL-9' },
  );
  assert.deepEqual(toSurveyPayload({ ...EMPTY_SURVEY_FORM, notes: ' Móp nhẹ ' }, 'cv-2'), {
    containerVisitId: 'cv-2',
    eirType: 'SURVEY',
    conditionCode: 'SOUND',
    sealStatus: 'INTACT',
    overallNotes: 'Móp nhẹ',
  });
});

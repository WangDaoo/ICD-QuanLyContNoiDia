// src/modules/workflow/workflow-shared-constants.spec.ts
import { PERMISSION_CODES } from '../../common/constants/permission-codes.constants';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/audit.constants';
import { CONTAINER_EVENT_TYPES } from '../containers/constants/container-event-types.constants';

describe('shared constants for the ContPark workflow', () => {
  it('declares the override permission, trouble case events and audit codes', () => {
    expect(PERMISSION_CODES.TROUBLE_GATE_OVERRIDE).toBe('trouble_gate.override');
    expect(CONTAINER_EVENT_TYPES.TROUBLE_CASE_OPENED).toBe('TROUBLE_CASE_OPENED');
    expect(CONTAINER_EVENT_TYPES.TROUBLE_CASE_OVERRIDDEN).toBe('TROUBLE_CASE_OVERRIDDEN');
    expect(CONTAINER_EVENT_TYPES.TROUBLE_CASE_RESOLVED).toBe('TROUBLE_CASE_RESOLVED');
    expect(AUDIT_ACTIONS.TROUBLE_CASE_OVERRIDE).toBe('TROUBLE_CASE_OVERRIDE');
    expect(AUDIT_ENTITY_TYPES.TROUBLE_CASE).toBe('TROUBLE_CASE');
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mapLiveCollections } from './live-view.mapper';

// Shape returned by GET /audit-logs (AuditService includes actorUser { id, name, email }).
const apiAuditLog = {
  id: 'audit-1',
  icdId: 'site-1',
  actorUserId: 'user-1',
  actorUser: { id: 'user-1', name: 'Nguyễn Văn A', email: 'a@example.test' },
  action: 'RELEASE_ORDER_CANCELLED',
  entityType: 'release_order',
  entityId: 'ro-1',
  oldDataJson: { status: 'AUTHORIZED' },
  newDataJson: { status: 'CANCELLED' },
  reason: 'Khách huỷ',
  requestId: 'req-1',
  createdAt: '2026-12-01T08:00:00.000Z',
};

const mapAudit = (row: Record<string, unknown>) =>
  mapLiveCollections({ auditLogs: [row] }, 'ADMIN').auditLogs[0];

describe('audit log mapping', () => {
  it('shows the actor name from the actorUser relation', () => {
    assert.equal(mapAudit(apiAuditLog)?.actor, 'Nguyễn Văn A');
  });

  it('falls back to the actor id when the user relation is missing', () => {
    assert.equal(mapAudit({ ...apiAuditLog, actorUser: null })?.actor, 'user-1');
  });

  it('shows "-" for a system action without an actor', () => {
    assert.equal(mapAudit({ ...apiAuditLog, actorUser: null, actorUserId: null })?.actor, '-');
  });

  it('shows the new data as details', () => {
    assert.equal(mapAudit(apiAuditLog)?.details, JSON.stringify({ status: 'CANCELLED' }));
  });

  it('shows the reason when the action recorded no new data', () => {
    assert.equal(mapAudit({ ...apiAuditLog, newDataJson: null })?.details, 'Khách huỷ');
  });

  it('keeps the request id and timestamp', () => {
    const row = mapAudit(apiAuditLog);
    assert.equal(row?.requestId, 'req-1');
    assert.equal(row?.timestamp, '2026-12-01T08:00:00.000Z');
  });
});

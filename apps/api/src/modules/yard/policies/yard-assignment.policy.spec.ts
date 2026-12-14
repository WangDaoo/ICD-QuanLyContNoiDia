// src/modules/yard/policies/yard-assignment.policy.spec.ts
import { ContainerVisitStatus } from '../../../generated/prisma/client';
import type { FootprintCheck } from '../utils/yard-footprint.util';
import { YardAssignmentPolicy, type CheckYardAssignmentInput } from './yard-assignment.policy';

const policy = new YardAssignmentPolicy();

const BASE_INPUT: CheckYardAssignmentInput = {
  visitState: ContainerVisitStatus.IN_YARD,
  containerType: 'DRY',
  grossWeight: null,
  hasActiveLocation: false,
  blockOperational: true,
  slotOperational: true,
  slotOccupied: false,
  supportedContainerType: null,
  reeferPower: false,
  maxWeight: null,
};

const CLEAN_FOOTPRINT: FootprintCheck = {
  occupiedBy: null,
  coveredBy: null,
  partnerStatus: 'NOT_NEEDED',
  partnerSlot: null,
};

describe('YardAssignmentPolicy — backward compatibility without footprint', () => {
  it('eligible when all clear', () => {
    const r = policy.checkAssignment(BASE_INPUT);
    expect(r.eligible).toBe(true);
  });

  it('blocked by SLOT_OCCUPIED via slotOccupied flag (old path)', () => {
    const r = policy.checkAssignment({ ...BASE_INPUT, slotOccupied: true });
    expect(r.blockers.some((b) => b.code === 'YARD_SLOT_OCCUPIED')).toBe(true);
  });
});

describe('YardAssignmentPolicy — with footprint', () => {
  it('eligible with clean footprint', () => {
    const r = policy.checkAssignment({ ...BASE_INPUT, footprint: CLEAN_FOOTPRINT });
    expect(r.eligible).toBe(true);
  });

  it('SLOT_OCCUPIED from footprint.occupiedBy', () => {
    const fp: FootprintCheck = { ...CLEAN_FOOTPRINT, occupiedBy: { role: 'ANCHOR', containerVisitId: 'v2', containerNumber: 'C2', containerSize: 'SIZE_20', anchorSlotId: 's1' } };
    const r = policy.checkAssignment({ ...BASE_INPUT, footprint: fp });
    expect(r.blockers.some((b) => b.code === 'YARD_SLOT_OCCUPIED')).toBe(true);
  });

  it('YARD_SLOT_COVERED from footprint.coveredBy', () => {
    const fp: FootprintCheck = { ...CLEAN_FOOTPRINT, coveredBy: { role: 'COVERED', containerVisitId: 'v3', containerNumber: 'C3', containerSize: 'SIZE_40', anchorSlotId: 's0' } };
    const r = policy.checkAssignment({ ...BASE_INPUT, footprint: fp });
    expect(r.blockers.some((b) => b.code === 'YARD_SLOT_COVERED')).toBe(true);
  });

  it('YARD_PARTNER_BAY_MISSING', () => {
    const fp: FootprintCheck = { ...CLEAN_FOOTPRINT, partnerStatus: 'MISSING', partnerSlot: null };
    const r = policy.checkAssignment({ ...BASE_INPUT, footprint: fp });
    expect(r.blockers.some((b) => b.code === 'YARD_PARTNER_BAY_MISSING')).toBe(true);
  });

  it('YARD_PARTNER_BAY_UNAVAILABLE — occupied', () => {
    const fp: FootprintCheck = { ...CLEAN_FOOTPRINT, partnerStatus: 'OCCUPIED', partnerSlot: { id: 'p1', yardBlockId: 'blk', rowNo: '01', bayNo: '3', tierNo: '1', slotCode: 'B-01-03-1', operational: true, supportedContainerType: null } };
    const r = policy.checkAssignment({ ...BASE_INPUT, footprint: fp });
    const b = r.blockers.find((b) => b.code === 'YARD_PARTNER_BAY_UNAVAILABLE');
    expect(b).toBeDefined();
    expect(b?.message).toContain('đang có container');
  });

  it('YARD_PARTNER_BAY_UNAVAILABLE — not operational', () => {
    const fp: FootprintCheck = { ...CLEAN_FOOTPRINT, partnerStatus: 'NOT_OPERATIONAL', partnerSlot: { id: 'p2', yardBlockId: 'blk', rowNo: '01', bayNo: '3', tierNo: '1', slotCode: 'B-01-03-1', operational: false, supportedContainerType: null } };
    const r = policy.checkAssignment({ ...BASE_INPUT, footprint: fp });
    const b = r.blockers.find((b) => b.code === 'YARD_PARTNER_BAY_UNAVAILABLE');
    expect(b?.message).toContain('đang ngưng dùng');
  });

  it('YARD_PARTNER_BAY_UNAVAILABLE — type unsupported', () => {
    const fp: FootprintCheck = { ...CLEAN_FOOTPRINT, partnerStatus: 'TYPE_UNSUPPORTED', partnerSlot: { id: 'p3', yardBlockId: 'blk', rowNo: '01', bayNo: '3', tierNo: '1', slotCode: 'B-01-03-1', operational: true, supportedContainerType: 'REEFER' } };
    const r = policy.checkAssignment({ ...BASE_INPUT, containerType: 'DRY', footprint: fp });
    const b = r.blockers.find((b) => b.code === 'YARD_PARTNER_BAY_UNAVAILABLE');
    expect(b?.message).toContain('không nhận container loại DRY');
  });

  it('OK footprint with 40ft partner — eligible', () => {
    const fp: FootprintCheck = { ...CLEAN_FOOTPRINT, partnerStatus: 'OK', partnerSlot: { id: 'p4', yardBlockId: 'blk', rowNo: '01', bayNo: '3', tierNo: '1', slotCode: 'B-01-03-1', operational: true, supportedContainerType: null } };
    const r = policy.checkAssignment({ ...BASE_INPUT, footprint: fp });
    expect(r.eligible).toBe(true);
  });
});

import { ContainerVisitStatus, TruckVisitStatus } from '../../../generated/prisma/client';
import { TruckVisitTransitionService } from './truck-visit-transition.service';

describe('TruckVisitTransitionService – inbound appointment completion', () => {
  const appointments = { completeByTruckVisitInTx: jest.fn() };
  const statePolicy = { assertCanComplete: jest.fn() };

  const makeTx = (states: ContainerVisitStatus[]) => ({
    truckVisitContainer: {
      findMany: jest
        .fn()
        .mockResolvedValue(states.map((state) => ({ containerVisit: { state } }))),
    },
    truckVisit: {
      update: jest.fn().mockResolvedValue({ id: 'tv-1', status: TruckVisitStatus.COMPLETED }),
    },
  });

  let service: TruckVisitTransitionService;

  beforeEach(() => {
    appointments.completeByTruckVisitInTx.mockReset().mockResolvedValue(1);
    statePolicy.assertCanComplete.mockReset();
    service = new TruckVisitTransitionService(statePolicy as never, appointments as never);
  });

  it('completes the inbound appointment when every container is in yard', async () => {
    const tx = makeTx([ContainerVisitStatus.IN_YARD, ContainerVisitStatus.IN_YARD]);

    const result = await service.completeIfAllContainersGateIn(tx as never, 'tv-1', 'user-1');

    expect(result).toMatchObject({ id: 'tv-1', status: TruckVisitStatus.COMPLETED });
    expect(appointments.completeByTruckVisitInTx).toHaveBeenCalledWith(tx, 'tv-1');
  });

  it('keeps the appointment untouched while a container is still outside the yard', async () => {
    const tx = makeTx([ContainerVisitStatus.IN_YARD, ContainerVisitStatus.AUTHORIZED]);

    const result = await service.completeIfAllContainersGateIn(tx as never, 'tv-1', 'user-1');

    expect(result).toBeNull();
    expect(tx.truckVisit.update).not.toHaveBeenCalled();
    expect(appointments.completeByTruckVisitInTx).not.toHaveBeenCalled();
  });

  it('complete() also completes the inbound appointment', async () => {
    const tx = makeTx([]);
    jest.spyOn(service, 'lockTruckVisit').mockResolvedValue({ id: 'tv-1' } as never);

    await service.complete(tx as never, { truckVisitId: 'tv-1', icdId: 'site-1' });

    expect(statePolicy.assertCanComplete).toHaveBeenCalled();
    expect(appointments.completeByTruckVisitInTx).toHaveBeenCalledWith(tx, 'tv-1');
  });
});

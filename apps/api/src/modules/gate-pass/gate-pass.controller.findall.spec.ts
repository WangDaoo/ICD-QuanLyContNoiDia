import 'reflect-metadata';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { QueryGatePassesDto } from './dto/query-gate-passes.dto';
import { GatePassListService } from './services/gate-pass-list.service';
import { GatePassController } from './gate-pass.controller';

describe('GatePassController.findAll — ICD scoping', () => {
  function setup() {
    const listService = { findAll: jest.fn() } as unknown as GatePassListService;
    const controller = new GatePassController(
      {} as never,
      {} as never,
      {} as never,
      listService,
    );
    return { controller, listService };
  }

  it('passes actor.icdId and the query to GatePassListService.findAll and returns the result', async () => {
    const { controller, listService } = setup();
    const serviceResult = { data: [], meta: { page: 1, pageSize: 50, total: 0, totalPages: 0, statusCounts: {} } };
    (listService.findAll as jest.Mock).mockResolvedValue(serviceResult);

    const actor: AuthenticatedUser = {
      id: 'user-1',
      icdId: 'icd-42',
      sessionId: 'sess-1',
      name: 'Gate Staff',
      email: 'gate@icd.vn',
      roleCodes: ['GATE_STAFF'],
      permissionCodes: ['container.read'],
      consigneeId: null,
    };
    const query = new QueryGatePassesDto();

    const result = await controller.findAll(query, actor);

    expect(listService.findAll).toHaveBeenCalledWith('icd-42', query);
    expect(result).toBe(serviceResult);
  });
});

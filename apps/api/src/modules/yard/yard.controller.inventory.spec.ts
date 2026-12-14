import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.types';
import { QueryYardInventoryDto } from './dto/query-yard-inventory.dto';
import type { YardInventoryResponse } from './inventory/yard-inventory.types';
import { YardInventoryQueryService } from './services/yard-inventory-query.service';
import { YardController } from './yard.controller';

const ACTOR = { id: 'user-1', icdId: 'icd-1' } as AuthenticatedUser;

const MOCK_RESPONSE: YardInventoryResponse = {
  items: [],
  meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
  summary: {
    inYard: 0,
    capacity: 0,
    occupied: 0,
    utilizationPct: 0,
    onHold: 0,
    overstay: 0,
    awaitingSlot: 0,
    pendingTasks: 0,
  },
};

function setup() {
  const inventoryQueryService = {
    listInventory: jest.fn().mockResolvedValue(MOCK_RESPONSE),
  } as unknown as YardInventoryQueryService;

  const controller = new YardController(
    {} as any, // catalogService
    {} as any, // assignmentService
    {} as any, // movementService
    {} as any, // inspectionService
    {} as any, // bookingService
    {} as any, // operationReadService
    inventoryQueryService,
  );

  return { controller, inventoryQueryService };
}

describe('YardController.getInventory', () => {
  it('delegates to listInventory with query and actor and returns the result', async () => {
    const { controller, inventoryQueryService } = setup();
    const query = plainToInstance(QueryYardInventoryDto, { pageSize: '20', search: 'MSKU' });
    const result = await controller.getInventory(query, ACTOR);
    expect(result).toBe(MOCK_RESPONSE);
    expect(inventoryQueryService.listInventory).toHaveBeenCalledWith(query, ACTOR);
  });

  it('defaults to pageSize 50 when not provided', () => {
    const dto = plainToInstance(QueryYardInventoryDto, {});
    expect(dto.pageSize).toBe(50);
  });
});

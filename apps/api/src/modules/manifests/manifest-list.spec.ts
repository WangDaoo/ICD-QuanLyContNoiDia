import 'reflect-metadata';

import { ManifestStatus } from '../../generated/prisma/client';
import { QueryManifestsDto } from './dto/manifest/query-manifests.dto';
import { ManifestService } from './services/manifest.service';

function setup() {
  const manifest = {
    count: jest.fn(async () => 3),
    findMany: jest.fn(async () => []),
    groupBy: jest.fn(async () => [
      { status: 'DRAFT', _count: { _all: 2 } },
      { status: 'SUBMITTED', _count: { _all: 1 } },
    ]),
  };
  const service = Reflect.construct(ManifestService, [{ manifest }]) as ManifestService;
  return { service, manifest };
}

const query = (values: Partial<QueryManifestsDto>) =>
  Object.assign(new QueryManifestsDto(), values);

describe('ManifestService.list', () => {
  it('meta có statusCounts đủ 3 trạng thái + ALL; trạng thái không có bản ghi = 0', async () => {
    const { service } = setup();
    const result = await service.list('icd-1', query({}));
    expect(result.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 3,
      totalPages: 1,
      statusCounts: {
        ALL: 3,
        DRAFT: 2,
        SUBMITTED: 1,
        CANCELLED: 0,
      },
    });
  });

  it('count nhận where có status; groupBy nhận where không có status', async () => {
    const { service, manifest } = setup();
    await service.list('icd-1', query({ status: ManifestStatus.DRAFT }));
    expect(manifest.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ status: 'DRAFT', icdId: 'icd-1' }),
    });
    expect(manifest.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      where: { icdId: 'icd-1' },
      _count: { _all: true },
    });
  });

  it('findMany nhận orderBy mảng, skip, take, include đúng', async () => {
    const { service, manifest } = setup();
    await service.list('icd-1', query({ sortBy: 'eta', sortOrder: 'asc' }));
    expect(manifest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ eta: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 20,
        include: expect.objectContaining({ shippingLine: true }),
      }),
    );
  });

  it('luôn có icdId trong where dù có nhiều bộ lọc', async () => {
    const { service, manifest } = setup();
    await service.list('icd-1', query({ manifestNo: 'MNF', vessel: 'COSCO' }));
    expect(manifest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ icdId: 'icd-1' }),
      }),
    );
  });
});

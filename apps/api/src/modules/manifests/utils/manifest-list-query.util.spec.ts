import 'reflect-metadata';

import { ManifestStatus, Prisma } from '../../../generated/prisma/client';
import { QueryManifestsDto } from '../dto/manifest/query-manifests.dto';
import {
  buildManifestListOrderBy,
  buildManifestListWhere,
} from './manifest-list-query.util';

const query = (values: Partial<QueryManifestsDto>) =>
  Object.assign(new QueryManifestsDto(), values);

describe('buildManifestListWhere', () => {
  it('phạm vi theo icdId khi không có bộ lọc', () => {
    expect(buildManifestListWhere('icd-1', query({}))).toEqual({ icdId: 'icd-1' });
  });

  it('thêm status và shippingLineId ở cấp cao nhất', () => {
    expect(
      buildManifestListWhere(
        'icd-1',
        query({ status: ManifestStatus.DRAFT, shippingLineId: 'sl-1' }),
      ),
    ).toEqual({
      icdId: 'icd-1',
      status: 'DRAFT',
      shippingLineId: 'sl-1',
    });
  });

  it('bỏ status khi includeStatus: false', () => {
    expect(
      buildManifestListWhere(
        'icd-1',
        query({ status: ManifestStatus.DRAFT }),
        { includeStatus: false },
      ),
    ).toEqual({ icdId: 'icd-1' });
  });

  it('eta range đặt ở cấp cao nhất', () => {
    const where = buildManifestListWhere(
      'icd-1',
      query({ etaFrom: '2026-01-01T00:00:00.000Z', etaTo: '2026-12-31T00:00:00.000Z' }),
    );
    expect(where.eta).toEqual({
      gte: new Date('2026-01-01T00:00:00.000Z'),
      lte: new Date('2026-12-31T00:00:00.000Z'),
    });
    expect(where).not.toHaveProperty('AND');
  });

  it('search đưa vào AND dưới dạng OR 3 nhánh, không đặt OR ở gốc', () => {
    const where = buildManifestListWhere('icd-1', query({ search: 'EVER' }));
    expect(where.AND).toEqual([
      {
        OR: [
          { manifestNo: { contains: 'EVER' } },
          { vesselName: { contains: 'EVER' } },
          { voyageNo: { contains: 'EVER' } },
        ],
      },
    ]);
    expect(where).not.toHaveProperty('OR');
  });

  it('vessel tạo OR [vesselName contains, voyageNo contains] trong AND', () => {
    const where = buildManifestListWhere('icd-1', query({ vessel: 'COSCO' }));
    expect(where.AND).toEqual([
      {
        OR: [
          { vesselName: { contains: 'COSCO' } },
          { voyageNo: { contains: 'COSCO' } },
        ],
      },
    ]);
  });

  it('manifestNo tạo đúng nhánh trong AND', () => {
    const where = buildManifestListWhere('icd-1', query({ manifestNo: 'MNF-01' }));
    expect(where.AND).toEqual([{ manifestNo: { contains: 'MNF-01' } }]);
  });

  it('search + vessel cùng lúc → AND có 2 phần tử', () => {
    const where = buildManifestListWhere('icd-1', query({ search: 'EVER', vessel: 'COSCO' }));
    const and = where.AND as Prisma.ManifestWhereInput[];
    expect(and).toHaveLength(2);
    // search OR đầu tiên
    expect(and[0]).toHaveProperty('OR');
    expect((and[0] as { OR: unknown[] }).OR).toHaveLength(3);
    // vessel OR thứ hai
    expect(and[1]).toHaveProperty('OR');
    expect((and[1] as { OR: unknown[] }).OR).toHaveLength(2);
  });

  it('chuỗi toàn khoảng trắng bị bỏ', () => {
    expect(
      buildManifestListWhere('icd-1', query({ search: '   ', vessel: '  ', manifestNo: ' ' })),
    ).toEqual({ icdId: 'icd-1' });
  });

  it('luôn có icdId dù có nhiều bộ lọc', () => {
    const where = buildManifestListWhere(
      'icd-2',
      query({ search: 'x', vessel: 'y', manifestNo: 'z' }),
    );
    expect(where.icdId).toBe('icd-2');
  });
});

describe('buildManifestListOrderBy', () => {
  it('mặc định createdAt desc + id tiebreaker', () => {
    expect(buildManifestListOrderBy(query({}))).toEqual([
      { createdAt: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('dùng sortBy eta + sortOrder asc', () => {
    expect(
      buildManifestListOrderBy(query({ sortBy: 'eta', sortOrder: 'asc' })),
    ).toEqual([{ eta: 'asc' }, { id: 'asc' }]);
  });

  it('manifestNo mặc định desc', () => {
    expect(buildManifestListOrderBy(query({ sortBy: 'manifestNo' }))).toEqual([
      { manifestNo: 'desc' },
      { id: 'desc' },
    ]);
  });
});

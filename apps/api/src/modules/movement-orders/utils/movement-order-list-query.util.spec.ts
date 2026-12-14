import 'reflect-metadata';

import { MovementOrderStatus, Prisma } from '../../../generated/prisma/client';
import { QueryMovementOrdersDto } from '../dto/query-movement-orders.dto';
import {
  buildMovementOrderListOrderBy,
  buildMovementOrderListWhere,
} from './movement-order-list-query.util';

const query = (values: Partial<QueryMovementOrdersDto>) =>
  Object.assign(new QueryMovementOrdersDto(), values);

describe('buildMovementOrderListWhere', () => {
  it('phạm vi theo icdId khi không có bộ lọc', () => {
    expect(buildMovementOrderListWhere('icd-1', query({}))).toEqual({
      containerVisit: { icdId: 'icd-1' },
    });
  });

  it('thêm status và containerVisitId ở cấp cao nhất', () => {
    expect(
      buildMovementOrderListWhere(
        'icd-1',
        query({ status: MovementOrderStatus.DRAFT, containerVisitId: 'cv-1' }),
      ),
    ).toEqual({
      containerVisit: { icdId: 'icd-1' },
      status: 'DRAFT',
      containerVisitId: 'cv-1',
    });
  });

  it('bỏ status khi includeStatus: false', () => {
    expect(
      buildMovementOrderListWhere(
        'icd-1',
        query({ status: MovementOrderStatus.DRAFT }),
        { includeStatus: false },
      ),
    ).toEqual({ containerVisit: { icdId: 'icd-1' } });
  });

  it('đưa search vào AND dưới dạng OR 3 nhánh, không đặt OR ở gốc', () => {
    const where = buildMovementOrderListWhere('icd-1', query({ search: 'MSCU' }));
    expect(where.AND).toEqual([
      {
        OR: [
          { containerVisit: { container: { containerNumber: { contains: 'MSCU' } } } },
          { containerVisit: { houseBl: { hblNumber: { contains: 'MSCU' } } } },
          {
            containerVisit: {
              houseBl: { masterBl: { manifest: { manifestNo: { contains: 'MSCU' } } } },
            },
          },
        ],
      },
    ]);
    expect(where).not.toHaveProperty('OR');
  });

  it('containerNumber tạo đúng nhánh trong AND', () => {
    const where = buildMovementOrderListWhere('icd-1', query({ containerNumber: 'MSCU1234' }));
    expect(where.AND).toEqual([
      { containerVisit: { container: { containerNumber: { contains: 'MSCU1234' } } } },
    ]);
  });

  it('manifestNo tạo đúng nhánh trong AND', () => {
    const where = buildMovementOrderListWhere('icd-1', query({ manifestNo: 'MNF-01' }));
    expect(where.AND).toEqual([
      {
        containerVisit: {
          houseBl: { masterBl: { manifest: { manifestNo: { contains: 'MNF-01' } } } },
        },
      },
    ]);
  });

  it('hblNumber tạo đúng nhánh trong AND', () => {
    const where = buildMovementOrderListWhere('icd-1', query({ hblNumber: 'HBL-01' }));
    expect(where.AND).toEqual([
      { containerVisit: { houseBl: { hblNumber: { contains: 'HBL-01' } } } },
    ]);
  });

  it('consigneeName tạo đúng nhánh trong AND', () => {
    const where = buildMovementOrderListWhere('icd-1', query({ consigneeName: 'Công ty A' }));
    expect(where.AND).toEqual([
      { containerVisit: { houseBl: { consignee: { name: { contains: 'Công ty A' } } } } },
    ]);
  });

  it('search + containerNumber cùng lúc → AND có 2 phần tử; OR nằm trong AND', () => {
    const where = buildMovementOrderListWhere(
      'icd-1',
      query({ search: 'MSCU', containerNumber: 'MSCU12' }),
    );
    const and = where.AND as Prisma.MovementOrderWhereInput[];
    expect(and).toHaveLength(2);
    expect(and[0]).toHaveProperty('OR');
    expect(and[1]).toEqual({
      containerVisit: { container: { containerNumber: { contains: 'MSCU12' } } },
    });
  });

  it('chuỗi toàn khoảng trắng bị bỏ', () => {
    expect(
      buildMovementOrderListWhere('icd-1', query({ search: '   ', containerNumber: '  ' })),
    ).toEqual({ containerVisit: { icdId: 'icd-1' } });
  });
});

describe('buildMovementOrderListOrderBy', () => {
  it('mặc định createdAt desc + id tiebreaker', () => {
    expect(buildMovementOrderListOrderBy(query({}))).toEqual([
      { createdAt: 'desc' },
      { id: 'desc' },
    ]);
  });

  it('dùng sortBy + sortOrder được truyền', () => {
    expect(
      buildMovementOrderListOrderBy(query({ sortBy: 'expiresAt', sortOrder: 'asc' })),
    ).toEqual([{ expiresAt: 'asc' }, { id: 'asc' }]);
  });

  it('authorizedAt mặc định desc', () => {
    expect(buildMovementOrderListOrderBy(query({ sortBy: 'authorizedAt' }))).toEqual([
      { authorizedAt: 'desc' },
      { id: 'desc' },
    ]);
  });
});

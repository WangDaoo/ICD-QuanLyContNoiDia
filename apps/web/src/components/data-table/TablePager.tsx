// apps/web/src/components/data-table/TablePager.tsx
import { PAGE_SIZES, type PageSize } from './table-query';

export interface TablePagerProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: PageSize) => void;
}

export function TablePager({ page, pageSize, total, onPageChange, onPageSizeChange }: TablePagerProps) {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const arrow = 'rounded border border-slate-300 px-2 py-0.5 disabled:cursor-not-allowed disabled:opacity-40';
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
      <span aria-live="polite">{`${from}–${to} / ${total} dòng`}</span>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1">
          Số dòng
          <select
            value={pageSize}
            onChange={(event) => {
              const size = PAGE_SIZES.find((item) => String(item) === event.target.value);
              if (size) onPageSizeChange(size);
            }}
            className="rounded border border-slate-300 px-1 py-0.5"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <button type="button" aria-label="Trang trước" disabled={page <= 1} onClick={() => onPageChange(page - 1)} className={arrow}>
          ‹
        </button>
        <span>{`Trang ${page}/${lastPage}`}</span>
        <button type="button" aria-label="Trang sau" disabled={page >= lastPage} onClick={() => onPageChange(page + 1)} className={arrow}>
          ›
        </button>
      </div>
    </div>
  );
}

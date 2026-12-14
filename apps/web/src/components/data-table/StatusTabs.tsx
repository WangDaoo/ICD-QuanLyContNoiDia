// apps/web/src/components/data-table/StatusTabs.tsx
import { ALL_STATUS } from './table-query';

export interface StatusTabOption {
  /** '' = Tất cả */
  value: string;
  label: string;
}

export interface StatusTabsProps {
  label: string;
  options: readonly StatusTabOption[];
  value: string;
  counts?: Record<string, number> | null;
  onChange: (value: string) => void;
}

export function StatusTabs({ label, options, value, counts, onChange }: StatusTabsProps) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
      {options.map((option) => {
        const selected = option.value === value;
        const count = counts?.[option.value || ALL_STATUS];
        return (
          <button
            key={option.value || ALL_STATUS}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 ${selected ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
          >
            {option.label}
            {count !== undefined && (
              <span className="rounded-full bg-slate-200 px-1.5 tabular-nums text-slate-700">{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

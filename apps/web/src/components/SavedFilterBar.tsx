import React, { useCallback, useEffect, useState } from 'react';
import { Bookmark, X, Save } from 'lucide-react';
import {
  savedFiltersService,
  type SavedFilterView,
  type UserSavedFilter,
} from '../services/api/saved-filters.service';

interface SavedFilterBarProps {
  view: SavedFilterView;
  currentFilter: Record<string, unknown>;
  activeFilterId: string | null;
  onApply: (filter: UserSavedFilter) => void;
  onClear: () => void;
}

/**
 * SavedFilterBar — dải chip bộ lọc đã lưu, hiển thị bên trên bảng danh sách.
 *
 * - Hiển thị danh sách bộ lọc đã lưu dưới dạng chip màu xanh.
 * - Cho phép lưu bộ lọc hiện tại với tên tùy chọn.
 * - Xóa bộ lọc theo yêu cầu người dùng.
 */
export const SavedFilterBar: React.FC<SavedFilterBarProps> = ({
  view,
  currentFilter,
  activeFilterId,
  onApply,
  onClear,
}) => {
  const [filters, setFilters] = useState<UserSavedFilter[]>([]);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showInput, setShowInput] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await savedFiltersService.list(view);
      setFilters(list);
    } catch {
      // silent — not critical
    }
  }, [view]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const created = await savedFiltersService.create({
        view,
        name: name.trim(),
        filterJson: currentFilter,
      });
      setFilters((prev) => [...prev, created]);
      setName('');
      setShowInput(false);
    } catch {
      setError('Không thể lưu bộ lọc. Thử lại sau.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await savedFiltersService.remove(id);
      setFilters((prev) => prev.filter((f) => f.id !== id));
      if (activeFilterId === id) onClear();
    } catch {
      // silent
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <Bookmark className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      <span className="text-slate-500 font-medium shrink-0">Bộ lọc đã lưu:</span>

      {filters.length === 0 && (
        <span className="text-slate-400 italic">Chưa có bộ lọc nào</span>
      )}

      {filters.map((f) => (
        // Two sibling <button> elements inside a <div> — avoids nested interactive
        // content which is invalid HTML and can cause AT/browser double-fire issues.
        <div
          key={f.id}
          className={`inline-flex items-center rounded-full border font-semibold transition ${
            activeFilterId === f.id
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
          }`}
        >
          <button
            type="button"
            onClick={() => onApply(f)}
            className="px-2.5 py-1 text-left"
          >
            {f.name}
          </button>
          <button
            type="button"
            aria-label={`Xóa bộ lọc ${f.name}`}
            onClick={(e) => void handleDelete(f.id, e)}
            className="pr-2 hover:text-red-500 transition"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      ))}

      {showInput ? (
        <form onSubmit={(e) => void handleSave(e)} className="flex items-center gap-1.5">
          <input
            autoFocus
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tên bộ lọc..."
            maxLength={100}
            className="border border-slate-300 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500 w-36"
          />
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="px-2 py-1 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1"
          >
            <Save className="w-3 h-3" />
            {saving ? 'Đang lưu...' : 'Lưu'}
          </button>
          <button
            type="button"
            onClick={() => { setShowInput(false); setName(''); setError(null); }}
            className="px-2 py-1 bg-slate-100 text-slate-600 rounded-lg hover:bg-slate-200"
          >
            Hủy
          </button>
          {error && <span className="text-red-500">{error}</span>}
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setShowInput(true)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed border-slate-300 text-slate-500 hover:border-blue-400 hover:text-blue-600 transition"
        >
          <Save className="w-3 h-3" />
          Lưu bộ lọc hiện tại
        </button>
      )}
    </div>
  );
};

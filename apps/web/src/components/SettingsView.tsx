import React, { useEffect, useRef, useState } from 'react';
import { ToggleLeft, ToggleRight } from 'lucide-react';
import { apiClient } from '../services/api/client';
import { hasWebPermission } from '../services/permissions';
import { useApp } from '../context/AppContext';
import { unwrapList } from '../services/mappers/api-response.mapper';
import {
  SETTING_DEFINITIONS,
  SETTING_GROUPS,
  defaultSettingValue,
  fromDraftValue,
  isSettingOn,
  parseSettingRows,
  toDraftValue,
  validateSettingValue,
  type BooleanSettingDefinition,
  type SettingDefinition,
} from '../services/setting-definitions';

function initialDrafts(stored: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    SETTING_DEFINITIONS.map((def) => [def.key, toDraftValue(def, stored[def.key])]),
  );
}

function canReset(def: SettingDefinition, stored: Record<string, string>): boolean {
  return stored[def.key] !== undefined;
}

export function SettingsView() {
  const { currentUser } = useApp();
  const canWrite = hasWebPermission(currentUser, 'settings.manage');

  const [stored, setStored] = useState<Record<string, string> | undefined>();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [retry, setRetry] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const busy = useRef(false);

  useEffect(() => {
    const abort = new AbortController();
    setStored(undefined);
    setError('');
    apiClient
      .get('/admin/settings', { signal: abort.signal })
      .then((body) => {
        if (abort.signal.aborted) return;
        const rows = unwrapList(body);
        const values = parseSettingRows(rows);
        setStored(values);
        setDraft(initialDrafts(values));
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'Không tải được cấu hình.');
      });
    return () => abort.abort();
  }, [currentUser.id, retry]);

  async function persist(def: SettingDefinition, value: string | null) {
    if (!canWrite || busy.current || !stored) return;
    busy.current = true;
    setPending(def.key);
    setError('');
    setNotice('');
    try {
      const path = '/admin/settings/' + def.key;
      if (value === null) {
        await apiClient.delete(path);
      } else {
        await apiClient.patch(path, { value });
      }
      const next = { ...stored };
      if (value === null) delete next[def.key];
      else next[def.key] = value;
      setStored(next);
      setDraft((old) => ({ ...old, [def.key]: toDraftValue(def, next[def.key]) }));
      setNotice('Đã lưu ' + def.label + '.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được cấu hình.');
    } finally {
      busy.current = false;
      setPending('');
    }
  }

  function submit(def: SettingDefinition) {
    if (!stored) return;
    const raw = draft[def.key] ?? '';
    const err = validateSettingValue(def, raw);
    if (err) {
      setFieldErrors((old) => ({ ...old, [def.key]: err }));
      return;
    }
    setFieldErrors((old) => { const next = { ...old }; delete next[def.key]; return next; });
    void persist(def, fromDraftValue(def, raw));
  }

  function reset(def: SettingDefinition) {
    const dflt = defaultSettingValue(def);
    const displayDefault = dflt ?? 'không đặt';
    if (!window.confirm('Khôi phục ' + def.label + ' về ' + displayDefault + '?')) return;
    void persist(def, null);
  }

  function toggle(def: BooleanSettingDefinition) {
    if (!stored) return;
    const current = isSettingOn(def, stored[def.key]);
    if (!current && def.disableWarning) {
      // turning off
    } else if (current && def.disableWarning) {
      if (!window.confirm(def.disableWarning)) return;
    }
    void persist(def, current ? 'false' : 'true');
  }

  function renderResetButton(def: SettingDefinition) {
    if (!canWrite || !stored || !canReset(def, stored)) return null;
    const dflt = defaultSettingValue(def);
    if (dflt === null) return null;
    return (
      <button
        type="button"
        disabled={!!pending}
        onClick={() => reset(def)}
        className="px-3 py-2 text-xs underline text-slate-500 hover:text-slate-700 disabled:opacity-50"
      >
        {`Khôi phục mặc định (${dflt})`}
      </button>
    );
  }

  function renderSwitch(def: BooleanSettingDefinition) {
    if (!stored) return null;
    const on = isSettingOn(def, stored[def.key]);
    const isBusy = pending === def.key;
    return (
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border bg-white p-4">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-slate-900">{def.label}</div>
          {def.description && <p className="mt-1 text-xs text-slate-500">{def.description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canWrite ? (
            <button
              type="button"
              aria-label={on ? `Tắt ${def.label}` : `Bật ${def.label}`}
              aria-pressed={on}
              disabled={isBusy || !!pending}
              onClick={() => toggle(def)}
              className="flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:opacity-50"
            >
              {on ? (
                <ToggleRight className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              ) : (
                <ToggleLeft className="h-4 w-4 text-slate-400" aria-hidden="true" />
              )}
              <span className={on ? 'text-emerald-700' : 'text-slate-500'}>
                {isBusy ? 'Đang lưu…' : on ? 'Bật' : 'Tắt'}
              </span>
            </button>
          ) : (
            <span className={`text-sm font-semibold ${on ? 'text-emerald-700' : 'text-slate-400'}`}>
              {on ? 'Bật' : 'Tắt'}
            </span>
          )}
          {renderResetButton(def)}
        </div>
      </div>
    );
  }

  function renderInput(def: Exclude<SettingDefinition, BooleanSettingDefinition>) {
    if (!stored) return null;
    const isBusy = pending === def.key;
    const fieldError = fieldErrors[def.key];
    const dflt = defaultSettingValue(def);
    const unchanged =
      draft[def.key] === toDraftValue(def, stored[def.key]) ||
      draft[def.key] === toDraftValue(def, stored[def.key] ?? dflt ?? '');
    return (
      <form
        key={def.key}
        onSubmit={(e) => { e.preventDefault(); submit(def); }}
        className="flex flex-wrap items-end gap-3 rounded-xl border bg-white p-4"
      >
        <label className="grid flex-1 min-w-48 gap-1 text-sm font-medium text-slate-900">
          {def.label}
          {def.description && <p className="text-xs font-normal text-slate-500">{def.description}</p>}
          <input
            className={`mt-1 rounded-md border px-3 py-2 text-sm ${fieldError ? 'border-red-400' : 'border-slate-300'}`}
            type={def.type === 'datetime' ? 'datetime-local' : 'number'}
            value={draft[def.key] ?? ''}
            disabled={!canWrite || !!pending}
            min={def.type === 'integer' ? def.min : undefined}
            max={def.type === 'integer' ? def.max : undefined}
            step={def.type === 'integer' ? 1 : undefined}
            onChange={(e) => {
              setDraft((old) => ({ ...old, [def.key]: e.target.value }));
              if (fieldErrors[def.key]) setFieldErrors((old) => { const n = { ...old }; delete n[def.key]; return n; });
            }}
          />
          {fieldError && <p className="text-xs text-red-600">{fieldError}</p>}
        </label>
        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={isBusy || !!pending || unchanged}
              className="px-4 py-2 text-sm font-semibold text-blue-700 underline disabled:opacity-50"
            >
              {isBusy ? 'Đang lưu…' : 'Lưu'}
            </button>
            {renderResetButton(def)}
          </div>
        )}
      </form>
    );
  }

  return (
    <section className="space-y-6">
      <h2 className="text-page font-semibold">Cấu hình hệ thống</h2>

      {error && (
        <p role="alert" className="text-rose-800 text-sm">
          {error}{' '}
          {!stored && (
            <button className="underline" onClick={() => setRetry((n) => n + 1)}>
              Thử lại
            </button>
          )}
        </p>
      )}
      {notice && (
        <p role="status" className="text-emerald-800 text-sm">
          {notice}
        </p>
      )}
      {!error && !stored && <p role="status" className="text-sm text-slate-500">Đang tải cấu hình…</p>}

      {stored &&
        SETTING_GROUPS.map((group) => {
          const defs = SETTING_DEFINITIONS.filter((def) => def.group === group.id);
          return (
            <div key={group.id} className="space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{group.label}</h3>
                <p className="text-xs text-slate-500">{group.description}</p>
              </div>
              {defs.map((def) => {
                if (def.type === 'boolean') return <React.Fragment key={def.key}>{renderSwitch(def)}</React.Fragment>;
                return <React.Fragment key={def.key}>{renderInput(def)}</React.Fragment>;
              })}
            </div>
          );
        })}
    </section>
  );
}

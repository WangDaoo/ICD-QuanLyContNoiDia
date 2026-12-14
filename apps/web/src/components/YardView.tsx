import { useEffect, useState } from 'react';
import { ArrowRightLeft, Grid, Settings2, Table2, Warehouse, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { NavTabId } from '../navigation-modules';
import type { OperationType } from '../navigation';
import { hasWebPermission } from '../services/permissions';
import type { YardInventoryRow } from '../types';
import { ContainerInspector } from './ContainerInspector';
import { YardAssignment } from './yard/YardAssignment';
import { YardConfigPanel } from './yard/YardConfigPanel';
import { YardInventoryGrid } from './yard/YardInventoryGrid';
import { YardOperations } from './yard/YardOperations';
import { YardSiteMap } from './yard/YardSiteMap';
import { useYardDialogFocus } from './yard/useYardDialogFocus';

interface Props {
  targetOperation?: { type: OperationType; id: string; visitId?: string };
  onNavigate: (tab: NavTabId, contextId?: string) => void;
  targetAssignVisitId?: string;
}

type YardTab = 'INVENTORY' | 'MAP' | 'TASKS' | 'CONFIG';
type YardAction = 'MOVE' | 'BOOKING' | 'INSPECTION';

const TABS = [
  ['INVENTORY', 'Tồn bãi', Table2],
  ['MAP', 'Sơ đồ bãi', Grid],
  ['TASKS', 'Công việc trong bãi', ArrowRightLeft],
  ['CONFIG', 'Cấu hình bãi', Settings2],
] as const;

export function YardView({ onNavigate, targetAssignVisitId, targetOperation }: Props) {
  const { containerVisits, currentUser } = useApp();
  const [tab, setTab] = useState<YardTab>(targetOperation ? 'TASKS' : 'INVENTORY');
  const [operation, setOperation] = useState<{
    action?: YardAction;
    visitId?: string;
    target?: Props['targetOperation'];
  }>({ target: targetOperation, visitId: targetOperation?.visitId });
  const [assign, setAssign] = useState<{ visitId?: string; slotCode?: string } | undefined>(
    targetAssignVisitId ? { visitId: targetAssignVisitId } : undefined,
  );
  const [reloadKey, setReloadKey] = useState(0);
  const [inspectedVisitId, setInspectedVisitId] = useState<string>();
  const [highlightSlotId, setHighlightSlotId] = useState<string>();
  const canAssign = hasWebPermission(currentUser, 'yard.update');

  useEffect(() => {
    if (targetAssignVisitId) {
      setTab('INVENTORY');
      setAssign({ visitId: targetAssignVisitId });
    }
  }, [targetAssignVisitId]);

  const closeAssign = () => {
    setAssign(undefined);
    setReloadKey((key) => key + 1);
  };
  const assignDialog = useYardDialogFocus(!!assign, closeAssign);

  const openTab = (next: YardTab) => {
    if (next === 'TASKS') setOperation({});
    if (next === 'INVENTORY' && tab !== 'INVENTORY') setReloadKey((key) => key + 1);
    setHighlightSlotId(undefined);
    setTab(next);
  };

  const openOperation = (action: YardAction, visitId?: string) => {
    setOperation({ action, visitId });
    setTab('TASKS');
  };

  const showOnMap = (row: YardInventoryRow) => {
    setHighlightSlotId(row.location?.slotId);
    setTab('MAP');
  };

  const openContainer = (visitId: string) => {
    if (containerVisits.some((visit) => visit.id === visitId)) setInspectedVisitId(visitId);
    else onNavigate('containers', visitId);
  };
  const inspectedVisit = containerVisits.find((visit) => visit.id === inspectedVisitId);

  return (
    <div className="space-y-4">
      <header className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap gap-4 items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Warehouse size={20} className="text-blue-600" />
            Vận hành Bãi Container
          </h2>
          <p className="text-xs text-slate-500 mt-1">Tồn bãi, sơ đồ, công việc và cấu hình bãi</p>
        </div>
        <nav
          aria-label="Chế độ vận hành bãi"
          className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold"
        >
          {TABS.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => openTab(id)}
              className={`px-3 py-2 rounded-md flex items-center gap-2 ${tab === id ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </nav>
      </header>
      <div hidden={tab !== 'INVENTORY'}>
        <YardInventoryGrid
          reloadKey={reloadKey}
          onOpenContainer={openContainer}
          onMove={(row) => openOperation('MOVE', row.visitId)}
          onInspect={(row) => openOperation('INSPECTION', row.visitId)}
          onAssign={(row) => setAssign({ visitId: row?.visitId })}
          onShowOnMap={showOnMap}
        />
      </div>
      {tab === 'MAP' && (
        <>
          <div className="border border-amber-200 bg-amber-50 rounded-lg px-4 py-3 text-xs text-amber-900">
            <strong>Thuật toán xếp vị trí:</strong> Đang trong quá trình phát triển
            {canAssign && (
              <button
                type="button"
                onClick={() => setAssign({})}
                className="ml-3 underline font-semibold"
              >
                Chọn vị trí thủ công
              </button>
            )}
          </div>
          <YardSiteMap
            highlightSlotId={highlightSlotId}
            onContainer={(id) => onNavigate('containers', id)}
            onAssign={(slotCode) => setAssign({ slotCode })}
            onOperation={openOperation}
          />
        </>
      )}
      {tab === 'TASKS' && (
        <YardOperations
          key={`${operation.action ?? ''}:${operation.visitId ?? ''}`}
          targetOperation={operation.target}
          initialAction={operation.action}
          initialVisitId={operation.visitId}
        />
      )}
      {tab === 'CONFIG' && <YardConfigPanel onNavigate={onNavigate} />}
      {assign && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <section
            ref={assignDialog.ref}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Xếp vị trí container"
            className="bg-slate-50 rounded-xl p-5 w-full max-w-5xl max-h-[90vh] overflow-y-auto"
            onKeyDown={assignDialog.onKeyDown}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">Xếp vị trí container</h3>
              <button
                type="button"
                aria-label="Đóng xếp vị trí"
                onClick={closeAssign}
                className="p-2"
              >
                <X size={17} />
              </button>
            </div>
            <YardAssignment
              key={`${assign.visitId ?? ''}:${assign.slotCode ?? ''}`}
              targetVisitId={assign.visitId}
              initialSlotCode={assign.slotCode ?? ''}
            />
          </section>
        </div>
      )}
      {inspectedVisit && (
        <ContainerInspector
          visit={inspectedVisit}
          onClose={() => setInspectedVisitId(undefined)}
          onViewEir={(containerNumber) => {
            setInspectedVisitId(undefined);
            onNavigate('eir', containerNumber);
          }}
        />
      )}
    </div>
  );
}

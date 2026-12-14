import React from 'react';
import { X } from 'lucide-react';
import { TAB_LABELS, type NavTabId, type NavModule, type NavUser, visibleModules, visibleTabs, moduleOf } from '../navigation-modules';
import { TAB_ICONS } from '../navigation-icons';
import type { NavBadges } from '../navigation-badges';

interface ModuleDrawerProps {
  activeTab: NavTabId;
  setActiveTab: (tab: NavTabId) => void;
  badges: NavBadges;
  user: NavUser;
  isOpen: boolean;
  onClose: () => void;
}

export const ModuleDrawer: React.FC<ModuleDrawerProps> = ({
  activeTab,
  setActiveTab,
  badges,
  user,
  isOpen,
  onClose,
}) => {
  const modules = visibleModules(user);

  const handleTabClick = (tab: NavTabId) => {
    setActiveTab(tab);
    onClose();
  };

  return (
    <>
      {isOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Điều hướng nghiệp vụ"
        aria-hidden={!isOpen}
        className={`fixed left-0 top-0 bottom-0 z-50 w-64 bg-slate-900 text-slate-300 flex flex-col lg:hidden transition-transform duration-200 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-4 h-14 border-b border-slate-800 shrink-0">
          <span className="text-sm font-semibold text-white">Menu</span>
          <button
            aria-label="Đóng menu"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-4 px-3 space-y-4 text-xs">
          {modules.map((navModule: NavModule) => {
            const tabs = visibleTabs(navModule, user);
            if (tabs.length === 0) return null;
            return (
              <div key={navModule.id} className="space-y-1">
                <div className="px-3 text-xs font-bold uppercase tracking-wider text-slate-400">
                  {navModule.label}
                </div>
                {tabs.map((tab) => {
                  const isActive = tab === activeTab;
                  const badge = badges[tab];
                  const Icon = TAB_ICONS[tab];
                  const label = TAB_LABELS[tab];
                  return (
                    <button
                      key={tab}
                      onClick={() => handleTabClick(tab)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg font-medium transition-colors ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-3 truncate">
                        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                        <span className="truncate">{label}</span>
                      </div>
                      {badge && (
                        <span className={`px-2 py-0.5 text-xs font-bold rounded-full shrink-0 ${badge.className}`}>
                          {badge.text}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </aside>
    </>
  );
};

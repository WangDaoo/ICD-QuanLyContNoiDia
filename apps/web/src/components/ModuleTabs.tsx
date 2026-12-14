import React from 'react';
import { TAB_LABELS, type NavTabId, type NavModule, type NavUser, visibleTabs, HIDDEN_TABS } from '../navigation-modules';
import { TAB_ICONS } from '../navigation-icons';
import type { NavBadges } from '../navigation-badges';

interface ModuleTabsProps {
  activeModule: NavModule;
  activeTab: NavTabId;
  setActiveTab: (tab: NavTabId) => void;
  badges: NavBadges;
  user: NavUser;
}

export const ModuleTabs: React.FC<ModuleTabsProps> = ({ activeModule, activeTab, setActiveTab, badges, user }) => {
  const tabs = visibleTabs(activeModule, user);

  if (tabs.length === 0) return null;

  return (
    <nav
      aria-label="Tab nghiệp vụ"
      className="flex overflow-x-auto border-b border-slate-200 bg-white shrink-0 select-none scrollbar-none"
    >
      {tabs.map((tab) => {
        const isActive = tab === activeTab;
        const badge = badges[tab];
        const Icon = TAB_ICONS[tab];
        const label = TAB_LABELS[tab];
        return (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            aria-current={isActive ? 'page' : undefined}
            className={`flex items-center gap-1.5 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              isActive
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{label}</span>
            {badge && (
              <span className={`px-1.5 py-0.5 text-xs font-bold rounded-full ${badge.className}`}>
                {badge.text}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
};

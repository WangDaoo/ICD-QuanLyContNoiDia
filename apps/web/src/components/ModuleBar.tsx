import React from 'react';
import { Menu } from 'lucide-react';
import { type NavModule, type NavTabId, type NavUser, visibleModules, moduleTarget } from '../navigation-modules';
import { moduleBadgeCount } from '../navigation-badges';
import type { NavBadges } from '../navigation-badges';

interface ModuleBarProps {
  activeTab: NavTabId;
  setActiveTab: (tab: NavTabId) => void;
  badges: NavBadges;
  user: NavUser;
  isMenuOpen: boolean;
  onMenuToggle: () => void;
}

export const ModuleBar: React.FC<ModuleBarProps> = ({
  activeTab,
  setActiveTab,
  badges,
  user,
  isMenuOpen,
  onMenuToggle,
}) => {
  const modules = visibleModules(user);

  const handleModuleClick = (navModule: NavModule) => {
    const target = moduleTarget(navModule.id, activeTab, user);
    if (target) setActiveTab(target);
  };

  return (
    <div className="flex items-center bg-slate-900 text-slate-300 h-10 shrink-0 select-none overflow-x-auto scrollbar-none">
      <button
        aria-label="Mở menu"
        aria-expanded={isMenuOpen}
        onClick={onMenuToggle}
        className="flex items-center justify-center w-10 h-10 shrink-0 text-slate-400 hover:text-white hover:bg-slate-800 lg:hidden"
      >
        <Menu className="w-5 h-5" />
      </button>

      {modules.map((navModule) => {
        const isActive = navModule.tabs.includes(activeTab);
        const count = moduleBadgeCount(navModule, badges, user);
        return (
          <button
            key={navModule.id}
            onClick={() => handleModuleClick(navModule)}
            aria-current={isActive ? 'true' : undefined}
            className={`flex items-center gap-1 px-3 h-10 text-sm font-medium whitespace-nowrap transition-colors ${
              isActive
                ? 'bg-blue-700 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <span>{navModule.label}</span>
            {count > 0 && (
              <span className="flex items-center justify-center min-w-4 h-4 px-1 text-xs font-bold bg-rose-600 text-white rounded-full">
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

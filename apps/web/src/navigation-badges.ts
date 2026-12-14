import { type NavTabId, type NavModule, type NavUser, visibleTabs } from './navigation-modules';

export interface NavBadge {
  count: number;
  text: string;
  className: string;
}

export type NavBadges = Partial<Record<NavTabId, NavBadge>>;

export interface NavBadgeInput {
  workQueue: unknown[];
  handovers: { status: string }[];
  holds: { status: string; containerVisitId: string }[];
  containerVisits: { id: string; state: string }[];
}

export function computeNavBadges(input: NavBadgeInput): NavBadges {
  const badges: NavBadges = {};

  const workQueueCount = input.workQueue.length;
  if (workQueueCount > 0) {
    badges['work-queue'] = { count: workQueueCount, text: String(workQueueCount), className: 'bg-rose-700 text-white' };
  }

  const holdVisitIds = new Set(input.holds.filter((h) => h.status === 'ACTIVE').map((h) => h.containerVisitId));
  const holdCount = input.containerVisits.filter((v) => v.state === 'IN_YARD' && holdVisitIds.has(v.id)).length;
  if (holdCount > 0) {
    badges['containers'] = { count: holdCount, text: `${holdCount} HOLD`, className: 'bg-amber-600 text-white' };
  }

  const pendingHandoverCount = input.handovers.filter((h) => h.status === 'PARTNER_CONFIRMED').length;
  if (pendingHandoverCount > 0) {
    badges['handovers'] = { count: pendingHandoverCount, text: `${pendingHandoverCount} chờ duyệt`, className: 'bg-amber-500 text-white' };
  }

  return badges;
}

export function moduleBadgeCount(navModule: NavModule, badges: NavBadges, user: NavUser): number {
  return visibleTabs(navModule, user).reduce((sum, tab) => sum + (badges[tab]?.count ?? 0), 0);
}

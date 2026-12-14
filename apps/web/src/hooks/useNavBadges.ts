import { useApp } from '../context/AppContext';
import { computeNavBadges, type NavBadges } from '../navigation-badges';

export function useNavBadges(): NavBadges {
  const { workQueue, handovers, holds, containerVisits } = useApp();
  return computeNavBadges({ workQueue, handovers, holds, containerVisits });
}

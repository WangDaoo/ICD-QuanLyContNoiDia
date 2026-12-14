import type { AuthUser } from '../features/auth/auth.types';
import { ACCESS_TOKEN_KEY, REFRESH_TOKEN_KEY } from './auth.storage.web';

// Match the tab-local lifetime of auth.storage.web, never the origin-wide cache.
export const profileMarkerStorage = {
  async getItem(key: string): Promise<string | null> {
    try {
      const storage = globalThis.sessionStorage;
      const raw = storage?.getItem(key);
      if (!raw) return null;
      const scope = JSON.parse(raw) as { userId?: string; sessionId?: string };
      if (!scope.userId || !scope.sessionId) return null;
      const tokens = [storage.getItem(ACCESS_TOKEN_KEY), storage.getItem(REFRESH_TOKEN_KEY)].filter(Boolean) as string[];
      // Claims only bind an already server-verified cache to this tab's credentials;
      // they never authenticate a user or enable offline writes.
      if (!tokens.length || !tokens.every(token => {
        const payload = token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
        if (!payload) return false;
        const claims = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '='))) as { sub?: string; sid?: string };
        return claims.sub === scope.userId && claims.sid === scope.sessionId;
      })) return null;
      return raw;
    } catch { return null; }
  },
  async setItem(key: string, value: string): Promise<void> {
    globalThis.sessionStorage?.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    globalThis.sessionStorage?.removeItem(key);
  },
};
export const profileSessionScope = (user: AuthUser): string | undefined => user.sessionId;

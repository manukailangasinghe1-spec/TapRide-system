import { create } from 'zustand';
import { api, getToken, request, setToken } from '../lib/api';
import type { LoginResponse, Me } from '../lib/types';

interface AuthStore {
  user: Me | null;
  /** true while the stored session is being checked on start-up */
  checking: boolean;
  signIn: (identifier: string, password: string) => Promise<Me>;
  acceptSession: (response: LoginResponse) => Me;
  clearSession: () => void;
  signOut: () => void;
  refreshUser: () => Promise<Me | null>;
  /** Checks the saved token once when the app starts. */
  restoreSession: () => Promise<void>;
}

/**
 * Login state for the whole app (SRS 4.1.6 state management).
 * The JWT itself stays in lib/api.ts; this store keeps the signed-in user.
 */
export const useAuthStore = create<AuthStore>((set, get) => ({
  user: null,
  checking: Boolean(getToken()),

  clearSession: () => {
    setToken(null);
    set({ user: null, checking: false });
  },

  signOut: () => {
    const token = getToken();
    get().clearSession();
    // Best-effort server-side revocation (TAP-141); local state clears immediately even offline.
    if (token) {
      void request('/api/v1/auth/logout', {
        method: 'POST',
        bearerToken: token,
        skipUnauthorized: true,
      }).catch(() => {
        // Offline or already invalid token — local session is already cleared.
      });
    }
  },

  acceptSession: (response) => {
    setToken(response.access_token);
    set({ user: response.user, checking: false });
    return response.user;
  },

  signIn: async (identifier, password) => {
    const response = await api.post<LoginResponse>('/api/v1/auth/login', { identifier, password });
    return get().acceptSession(response);
  },

  refreshUser: async () => {
    if (!getToken()) {
      set({ user: null });
      return null;
    }
    const me = await api.get<Me>('/api/v1/auth/me');
    set({ user: me });
    return me;
  },

  restoreSession: async () => {
    if (!getToken()) {
      set({ checking: false });
      return;
    }
    try {
      const me = await api.get<Me>('/api/v1/auth/me');
      set({ user: me });
    } catch (err) {
      // Keep the token when the server is merely unreachable; drop it when rejected.
      const status = (err as { status?: number }).status;
      if (status && status >= 400 && status < 500) get().clearSession();
    } finally {
      set({ checking: false });
    }
  },
}));

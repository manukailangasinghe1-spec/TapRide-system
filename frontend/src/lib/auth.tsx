import { useEffect, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { onUnauthorized } from './api';
import { useAuthStore } from '../store/authStore';

/** Restores the saved session once and clears local session when the API answers 401. */
export function AuthProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const { restoreSession, clearSession } = useAuthStore.getState();
    void restoreSession();
    return onUnauthorized(clearSession);
  }, []);
  return <>{children}</>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useAuthStore(
    useShallow((s) => ({
      user: s.user,
      checking: s.checking,
      signIn: s.signIn,
      acceptSession: s.acceptSession,
      signOut: s.signOut,
      refreshUser: s.refreshUser,
    })),
  );
}

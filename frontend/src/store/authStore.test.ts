import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getToken } from '../lib/api';
import type { LoginResponse } from '../lib/types';
import { useAuthStore } from './authStore';

const session = {
  access_token: 'test-token',
  user: { id: 1, role: 'passenger', full_name: 'Test Passenger', must_change_password: false },
} as unknown as LoginResponse;

describe('auth store', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: null, checking: false });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Signed out.' }), { status: 200 })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the user and token after a successful login', () => {
    useAuthStore.getState().acceptSession(session);
    expect(useAuthStore.getState().user).toEqual(session.user);
    expect(getToken()).toBe('test-token');
  });

  it('clears the user and token on sign out and calls server logout', () => {
    useAuthStore.getState().acceptSession(session);
    useAuthStore.getState().signOut();
    expect(useAuthStore.getState().user).toBeNull();
    expect(getToken()).toBeNull();
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/auth\/logout$/),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      }),
    );
  });

  it('clears local session without calling logout when clearSession is used', () => {
    useAuthStore.getState().acceptSession(session);
    useAuthStore.getState().clearSession();
    expect(useAuthStore.getState().user).toBeNull();
    expect(getToken()).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('finishes the start-up check when there is no saved token', async () => {
    useAuthStore.setState({ checking: true });
    await useAuthStore.getState().restoreSession();
    expect(useAuthStore.getState().checking).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
  });
});

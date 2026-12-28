import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';

const stage = (id: number, name: string) => ({ id, stage_order: id, name, distance_from_origin_km: id, is_active: true });
const route = { id: 1, route_code: 'R1', name: 'Alpha - Gamma', stages: [stage(1, 'Alpha'), stage(2, 'Beta'), stage(3, 'Gamma')] };

let busStage: number;
let pings: number;
let onFix: ((pos: unknown) => void) | null;
let clearWatch: ReturnType<typeof vi.fn>;

function respond(path: string): unknown {
  if (path === '/api/v1/auth/me') return { user: { id: 1, role: 'conductor', full_name: 'Test Conductor', must_change_password: false }, id: 1, role: 'conductor', full_name: 'Test Conductor', must_change_password: false };
  if (path === '/api/v1/conductor/dashboard') {
    return {
      assigned: true, shift: null, driver: null, conductor: null, recent: [], summary: null, route,
      bus: { id: 1, plate_number: 'NB-1111', seat_capacity: 40, current_stage_id: busStage, current_stage_source: 'gps' },
    };
  }
  if (path === '/api/v1/conductor/location') {
    pings += 1;
    busStage = 2;
    return {
      accepted: true, rate_limited: false, stage_changed: true, stage_status: 'updated', current_stage_id: 2,
      current_stage_name: 'Beta', current_stage_source: 'gps', nearest_stage_id: 2, nearest_stage_name: 'Beta',
      distance_m: 5, accuracy_m: 10, last_location_at: new Date().toISOString(),
    };
  }
  if (path.startsWith('/api/v1/conductor/bus-qr/')) {
    return {
      token: 't', expires_at: Math.floor(Date.now() / 1000) + 60, expires_in: 60, svg: '<svg/>',
      kind: path.split('/').pop(), stage_id: busStage, stage_name: route.stages[busStage - 1].name,
    };
  }
  if (path === '/api/v1/conductor/fare') return { fare: 50 };
  return { items: [] };
}

const sendFix = () => act(async () => {
  onFix?.({ coords: { latitude: 8.3, longitude: 80.4, accuracy: 10, speed: null, heading: null } });
});

beforeEach(() => {
  busStage = 1;
  pings = 0;
  onFix = null;
  clearWatch = vi.fn(() => { onFix = null; });
  window.localStorage.setItem('tapride.token', 'test');
  window.localStorage.setItem('tapride.gpsAutoStage', '1');
  window.history.pushState({}, '', '/conductor');
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(respond(new URL(url).pathname)), { status: 200 })));
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { watchPosition: (ok: (pos: unknown) => void) => { onFix = ok; return 1; }, clearWatch },
  });
});

afterEach(() => {
  cleanup(); // unmount while the fake geolocation still exists
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'geolocation');
});

const openPage = async (label: string) => fireEvent.click((await screen.findAllByRole('link', { name: label }))[0]);

describe('auto stage across conductor pages', () => {
  it('keeps sending GPS on the QR page and moves the QR to the new stage', async () => {
    render(<App />);
    await waitFor(() => expect(onFix).not.toBeNull());
    await openPage('Bus QR');
    await screen.findByText(/· Alpha \(GPS\)/);

    expect(onFix).not.toBeNull();
    await sendFix();

    expect(pings).toBe(1);
    await screen.findByText(/· Beta \(GPS\)/);
  });

  it('keeps the stage a cash ticket was started at when the bus moves on', async () => {
    render(<App />);
    await waitFor(() => expect(onFix).not.toBeNull());
    await openPage('Cash ticket');
    const from = await screen.findByLabelText<HTMLSelectElement>('From stage');
    expect(from.value).toBe('1');
    fireEvent.change(screen.getByLabelText('To stage'), { target: { value: '3' } });

    await sendFix();
    await waitFor(() => expect(pings).toBe(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });

    expect(from.value).toBe('1');
  });

  it('stops GPS when the conductor leaves the conductor pages', async () => {
    render(<App />);
    await waitFor(() => expect(onFix).not.toBeNull());
    fireEvent.click(screen.getByRole('link', { name: 'Help' }));
    await waitFor(() => expect(clearWatch).toHaveBeenCalled());
    expect(onFix).toBeNull();
  });
});

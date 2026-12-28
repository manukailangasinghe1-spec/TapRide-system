import { describe, expect, it } from 'vitest';
import type { BusLocation } from '../lib/types';
import { summarizeBusLocations } from './fleetLocationSummary';

const makeBus = (overrides: Partial<BusLocation>): BusLocation => ({
  bus_id: 1,
  plate_number: 'NB-1111',
  latitude: 8.33,
  longitude: 80.41,
  current_stage_id: 1,
  current_stage_name: 'Alpha',
  current_stage_source: 'gps',
  last_location_at: new Date().toISOString(),
  is_live: true,
  ...overrides,
});

describe('summarizeBusLocations', () => {
  it('counts live, stale and no-GPS buses separately', () => {
    const counts = summarizeBusLocations([
      makeBus({ bus_id: 1, is_live: true }),
      makeBus({ bus_id: 2, is_live: false }),
      makeBus({ bus_id: 3, latitude: null, longitude: null, is_live: false }),
    ]);
    expect(counts).toEqual({ live: 1, stale: 1, noGps: 1 });
  });
});

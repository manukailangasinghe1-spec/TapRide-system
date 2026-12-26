import type { BusLocation } from '../lib/types';

export function summarizeBusLocations(buses: BusLocation[]): { live: number; stale: number; noGps: number } {
  let live = 0;
  let stale = 0;
  let noGps = 0;
  for (const b of buses) {
    if (b.latitude == null || b.longitude == null) noGps += 1;
    else if (b.is_live) live += 1;
    else stale += 1;
  }
  return { live, stale, noGps };
}

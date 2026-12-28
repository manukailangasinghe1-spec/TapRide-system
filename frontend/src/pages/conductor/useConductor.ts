import { createContext, useContext } from 'react';
import { api } from '../../lib/api';
import type { AsyncState } from '../../lib/hooks';
import type { RouteInfo } from '../../lib/types';
import type { GpsTracker } from './useGpsTracker';

export interface Activity {
  type: string;
  id: string;
  title: string;
  detail: string;
  amount: number | null;
  status: string;
  occurred_at: string;
}

export interface LocationReport {
  accepted: boolean;
  rate_limited: boolean;
  stage_changed: boolean;
  stage_status: string;
  current_stage_id: number | null;
  current_stage_name: string | null;
  current_stage_source: 'manual' | 'gps' | null;
  nearest_stage_id: number | null;
  nearest_stage_name: string | null;
  distance_m: number | null;
  accuracy_m: number;
  last_location_at: string;
}

export interface ConductorDashboard {
  assigned: boolean;
  message?: string;
  shift: string | null;
  bus: {
    id: number;
    plate_number: string;
    seat_capacity: number;
    current_stage_id: number | null;
    current_stage_source?: 'manual' | 'gps' | null;
    current_stage_updated_at?: string | null;
    last_location_at?: string | null;
    last_gps_accuracy_m?: number | null;
  } | null;
  route: RouteInfo | null;
  driver: { name: string; shift: string | null } | null;
  conductor: { name: string; shift: string | null } | null;
  summary: {
    date: string;
    digital_fares: number;
    digital_journeys: number;
    cash_fares: number;
    cash_tickets: number;
    passengers: number;
    open_journeys: number;
  } | null;
  recent: Activity[];
}

export interface ConductorLive {
  dash: AsyncState<ConductorDashboard>;
  gps: GpsTracker;
}

/** Filled by ConductorLiveLayout, which stays mounted while the conductor moves between pages. */
export const ConductorLiveContext = createContext<ConductorLive | null>(null);

export function useConductorLive(): ConductorLive {
  const live = useContext(ConductorLiveContext);
  if (!live) throw new Error('Conductor pages must be rendered inside ConductorLiveLayout.');
  return live;
}

export function useConductorDashboard() {
  return useConductorLive().dash;
}

export async function setCurrentStage(stageId: number): Promise<{ current_stage_id: number; name: string; current_stage_source?: 'manual' | 'gps' }> {
  return api.put('/api/v1/conductor/current-stage', { stage_id: stageId });
}

export async function reportConductorLocation(payload: {
  latitude: number;
  longitude: number;
  accuracy_m: number;
  speed_kmh?: number | null;
  heading?: number | null;
}): Promise<LocationReport> {
  return api.post('/api/v1/conductor/location', payload);
}

export function activeStages(route: RouteInfo | null) {
  return (route?.stages ?? []).filter((s) => s.is_active).sort((a, b) => a.stage_order - b.stage_order);
}

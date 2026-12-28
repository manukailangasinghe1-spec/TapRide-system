import { useEffect, useRef, useState } from 'react';
import { errorText } from '../../lib/api';
import { useOnline } from '../../lib/hooks';
import { reportConductorLocation, type LocationReport } from './useConductor';

export type GpsState = 'off' | 'starting' | 'active' | 'low_accuracy' | 'denied' | 'unsupported' | 'offline' | 'error';

const STORAGE_KEY = 'tapride.gpsAutoStage';
const PING_INTERVAL_MS = 15_000;
const LOW_ACCURACY_M = 50;

export function gpsStatusMeta(state: GpsState, accuracyM?: number | null): { label: string; color: 'green' | 'amber' | 'red' | 'slate' | 'blue' } {
  const acc = accuracyM != null ? ` (±${Math.round(accuracyM)} m)` : '';
  switch (state) {
    case 'active':
      return { label: `GPS Active${acc}`, color: 'green' };
    case 'low_accuracy':
      return { label: `Low accuracy${acc}`, color: 'amber' };
    case 'starting':
      return { label: 'Finding GPS…', color: 'blue' };
    case 'denied':
      return { label: 'Permission denied', color: 'red' };
    case 'unsupported':
      return { label: 'GPS unsupported', color: 'slate' };
    case 'offline':
      return { label: 'Offline (paused)', color: 'amber' };
    case 'error':
      return { label: 'GPS error', color: 'red' };
    default:
      return { label: 'GPS Off', color: 'slate' };
  }
}

function readStoredToggle(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export interface GpsTracker {
  enabled: boolean;
  setEnabled: (value: boolean) => void;
  state: GpsState;
  lastReport: LocationReport | null;
  error: string | null;
}

/**
 * Watches the conductor device GPS and posts updates every ~15 s while online.
 * Never queues or stores location pings locally when offline.
 */
export function useGpsTracker({ activeBus, onStageChanged }: {
  activeBus: boolean;
  onStageChanged: () => void;
}): GpsTracker {
  const online = useOnline();
  const [enabled, setEnabledState] = useState<boolean>(() => readStoredToggle());
  const [state, setState] = useState<GpsState>('off');
  const [lastReport, setLastReport] = useState<LocationReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastSentRef = useRef<number>(0);
  const onStageChangedRef = useRef(onStageChanged);
  useEffect(() => {
    onStageChangedRef.current = onStageChanged;
  }, [onStageChanged]);

  const setEnabled = (value: boolean) => {
    setEnabledState(value);
    try {
      window.localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
    } catch {
      // ignore private storage blocks
    }
    if (!value) {
      setState('off');
      setError(null);
    }
  };

  useEffect(() => {
    if (!enabled || !activeBus) return undefined;
    if (!online) return undefined;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return undefined;

    let cancelled = false;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (cancelled) return;
        const now = Date.now();
        if (now - lastSentRef.current < PING_INTERVAL_MS) return;
        lastSentRef.current = now;
        const { latitude, longitude, accuracy, speed, heading } = pos.coords;
        const speedKmh = speed != null && speed >= 0 ? speed * 3.6 : null;
        const headingDeg = heading != null && Number.isFinite(heading) && heading >= 0 && heading <= 360 ? heading : null;

        void reportConductorLocation({
          latitude,
          longitude,
          accuracy_m: Math.max(1, accuracy),
          speed_kmh: speedKmh,
          heading: headingDeg,
        })
          .then((res) => {
            if (cancelled) return;
            setLastReport(res);
            setError(null);
            setState(accuracy > LOW_ACCURACY_M ? 'low_accuracy' : 'active');
            if (res.stage_changed) onStageChangedRef.current();
          })
          .catch((err) => {
            if (cancelled) return;
            setError(errorText(err));
            setState('error');
          });
      },
      (geoErr) => {
        if (cancelled) return;
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setState('denied');
          setError('Location permission denied. You can still select stages manually.');
        } else {
          setState('error');
          setError('Could not read GPS location. Manual stage selection remains available.');
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );

    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [enabled, activeBus, online]);

  const effectiveState: GpsState = !enabled || !activeBus
    ? 'off'
    : !online
      ? 'offline'
      : typeof navigator === 'undefined' || !('geolocation' in navigator)
        ? 'unsupported'
        : state === 'off'
          ? 'starting'
          : state;

  return { enabled, setEnabled, state: effectiveState, lastReport, error };
}

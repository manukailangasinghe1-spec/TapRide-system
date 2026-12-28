import { Outlet, useLocation } from 'react-router-dom';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { ConductorLiveContext, type ConductorDashboard } from './useConductor';
import { useGpsTracker } from './useGpsTracker';

/**
 * Wraps every conductor page so GPS auto-stage keeps running when the conductor leaves the
 * dashboard, e.g. to show the Entry/Exit QR. The dashboard data is shared, so a stage change
 * reaches whichever page is open; it is also refreshed on each page change.
 */
export default function ConductorLiveLayout() {
  const { pathname } = useLocation();
  const dash = useApi(() => api.get<ConductorDashboard>('/api/v1/conductor/dashboard'), [pathname]);
  const hasBus = Boolean(dash.data?.assigned && dash.data.bus && dash.data.route);
  const gps = useGpsTracker({ activeBus: hasBus, onStageChanged: dash.reload });

  return (
    <ConductorLiveContext.Provider value={{ dash, gps }}>
      <Outlet />
    </ConductorLiveContext.Provider>
  );
}

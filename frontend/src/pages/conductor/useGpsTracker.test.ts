import { describe, expect, it } from 'vitest';
import { gpsStatusMeta } from './useGpsTracker';

describe('gpsStatusMeta', () => {
  it('formats active accuracy label', () => {
    expect(gpsStatusMeta('active', 18.4)).toEqual({ label: 'GPS Active (±18 m)', color: 'green' });
  });

  it('formats low accuracy, denied, offline and off states', () => {
    expect(gpsStatusMeta('low_accuracy', 82)).toEqual({ label: 'Low accuracy (±82 m)', color: 'amber' });
    expect(gpsStatusMeta('denied')).toEqual({ label: 'Permission denied', color: 'red' });
    expect(gpsStatusMeta('offline')).toEqual({ label: 'Offline (paused)', color: 'amber' });
    expect(gpsStatusMeta('off')).toEqual({ label: 'GPS Off', color: 'slate' });
  });
});

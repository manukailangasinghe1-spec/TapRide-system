import { describe, expect, it } from 'vitest';
import { cleanAccountNumber } from './useBankDetails';

describe('cleanAccountNumber', () => {
  it('removes spaces and dashes', () => {
    expect(cleanAccountNumber('1234 5678-9012')).toBe('123456789012');
  });

  it('leaves plain digits unchanged', () => {
    expect(cleanAccountNumber('123456')).toBe('123456');
  });
});

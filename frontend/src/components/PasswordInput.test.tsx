import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PasswordInput } from './ui';

afterEach(cleanup);

it('shows and hides the typed password without submitting the form', () => {
  const onSubmit = vi.fn();
  render(<form onSubmit={onSubmit}><PasswordInput placeholder="pw" defaultValue="Travel2026" /></form>);
  const box = screen.getByPlaceholderText('pw') as HTMLInputElement;
  expect(box.type).toBe('password');

  fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
  expect(box.type).toBe('text');
  expect(box.value).toBe('Travel2026');

  fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
  expect(box.type).toBe('password');
  expect(onSubmit).not.toHaveBeenCalled();
});

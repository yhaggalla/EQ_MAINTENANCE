import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { SearchableSelect } from './SearchableSelect';

afterEach(cleanup);

it('filters a long select, skips disabled matches, accepts with Enter, and cancels without changing the selection', () => {
  function Picker() {
    const [value, setValue] = useState('');
    return <><label htmlFor="position">Position</label><SearchableSelect id="position" value={value} onChange={event => setValue(event.target.value)}>
      <option value="">Choose</option>
      {Array.from({ length: 10 }, (_, index) => <option key={index} value={String(index)} disabled={index === 1}>Trolley {index}</option>)}
      <option value="hoist">Hoist</option>
    </SearchableSelect><output>{value}</output></>;
  }
  render(<Picker />);
  const input = screen.getByRole<HTMLInputElement>('combobox', { name: 'Position' });
  fireEvent.change(input, { target: { value: 'trolley' } });
  expect(screen.queryByRole('option', { name: 'Hoist' })).toBeNull();
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  expect(input.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Trolley 2' }).id);
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(screen.getByRole('status').textContent).toBe('2');
  expect(input.value).toBe('Trolley 2');
  fireEvent.change(input, { target: { value: 'not here' } });
  expect(screen.getByText('No matching options.')).toBeTruthy();
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(input.getAttribute('aria-expanded')).toBe('false');
  expect(input.value).toBe('Trolley 2');
});

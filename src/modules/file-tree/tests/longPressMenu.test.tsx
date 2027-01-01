import assert from 'node:assert/strict';

import { act, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, test, vi } from 'vitest';

import FileContextMenu from '@/modules/file-tree/FileContextMenu';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (_key: string, fallback: string) => fallback }) }));

const TOUCH = { touches: [{ clientX: 20, clientY: 30 }] };
const renderRow = () => {
  render(
    <FileContextMenu item={{ name: 'a.txt', type: 'file', path: '/a.txt' }}>
      <p>a.txt</p>
    </FileContextMenu>,
  );
  return screen.getByText('a.txt');
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('a long press opens the menu, and lifting the finger does not tap the row', () => {
  const row = renderRow();
  fireEvent.touchStart(row, TOUCH);
  act(() => void vi.advanceTimersByTime(600));
  assert.ok(screen.getByRole('menu'));

  const lift = createEvent.touchEnd(row);
  fireEvent(row, lift);
  assert.equal(lift.defaultPrevented, true);
});

test('a tap and a scroll leave the menu closed', () => {
  const row = renderRow();
  fireEvent.touchStart(row, TOUCH);
  const lift = createEvent.touchEnd(row);
  fireEvent(row, lift);
  assert.equal(lift.defaultPrevented, false);

  fireEvent.touchStart(row, TOUCH);
  fireEvent.touchMove(row, TOUCH);
  act(() => void vi.advanceTimersByTime(600));
  assert.equal(screen.queryByRole('menu'), null);
});

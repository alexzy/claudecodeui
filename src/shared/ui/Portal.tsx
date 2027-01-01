import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Used by the file-tree and git-panel modules around every dialog, menu and
 * toast. Both sit in the sidebar, whose blur and whose drawer animation would
 * otherwise hold a `fixed` child inside the sidebar instead of the window.
 */
export function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}

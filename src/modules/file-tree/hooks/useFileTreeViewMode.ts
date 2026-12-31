import { useCallback, useState } from 'react';

import type { FileTreeViewMode } from '@/shared/types';

const FILE_TREE_VIEW_MODE_STORAGE_KEY = 'file-tree-view-mode';

// The docked tree remembers its own mode: the full-width default, with its
// columns, does not fit the sidebar.
const DOCKED_VIEW_MODE_STORAGE_KEY = 'file-tree-docked-view-mode';

const FILE_TREE_DEFAULT_VIEW_MODE: FileTreeViewMode = 'detailed';
const DOCKED_DEFAULT_VIEW_MODE: FileTreeViewMode = 'simple';

const FILE_TREE_VIEW_MODES: FileTreeViewMode[] = ['simple', 'compact', 'detailed'];

type UseFileTreeViewModeResult = {
  viewMode: FileTreeViewMode;
  changeViewMode: (mode: FileTreeViewMode) => void;
};

function readStoredViewMode(storageKey: string, defaultMode: FileTreeViewMode): FileTreeViewMode {
  try {
    const savedViewMode = localStorage.getItem(storageKey);
    if (savedViewMode && FILE_TREE_VIEW_MODES.includes(savedViewMode as FileTreeViewMode)) {
      return savedViewMode as FileTreeViewMode;
    }
  } catch {
    // Keep default view mode when storage is unavailable.
  }
  return defaultMode;
}

export function useFileTreeViewMode(isDocked = false): UseFileTreeViewModeResult {
  const storageKey = isDocked ? DOCKED_VIEW_MODE_STORAGE_KEY : FILE_TREE_VIEW_MODE_STORAGE_KEY;
  // Read once during initialization instead of syncing from an effect, so the
  // first paint already uses the persisted mode.
  const [viewMode, setViewMode] = useState<FileTreeViewMode>(() => readStoredViewMode(
    storageKey,
    isDocked ? DOCKED_DEFAULT_VIEW_MODE : FILE_TREE_DEFAULT_VIEW_MODE,
  ));

  const changeViewMode = useCallback((mode: FileTreeViewMode) => {
    setViewMode(mode);

    try {
      localStorage.setItem(storageKey, mode);
    } catch {
      // Keep runtime state even when persistence fails.
    }
  }, [storageKey]);

  return {
    viewMode,
    changeViewMode,
  };
}


import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import type { SidebarRequest, SidebarView } from '@/shared/types';

const OPEN_VIEWS_STORAGE_KEY = 'sidebar-open-views';
/** What a project unfolds to until its views are folded or unfolded by hand. */
const DEFAULT_VIEWS: SidebarView[] = ['chat'];

type OpenViews = Record<string, SidebarView[]>;

type WorkspaceLayoutState = {
  /** Each project folds its views on its own, and any number of them can be open. */
  isViewOpen: (projectId: string, view: SidebarView) => boolean;
  toggleView: (projectId: string, view: SidebarView) => void;
  /** The last view something outside the sidebar asked for; a new object for every request. */
  sidebarRequest: SidebarRequest | null;
  /** Opens a view of a project from anywhere, optionally at a folder of its file tree. */
  showInSidebar: (request: SidebarRequest) => void;
  isTerminalOpen: boolean;
  toggleTerminal: () => void;
};

function readStoredOpenViews(): OpenViews {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(OPEN_VIEWS_STORAGE_KEY) ?? '{}');
    if (typeof stored !== 'object' || stored === null) return {};
    return Object.fromEntries(Object.entries(stored).filter(([, views]) => Array.isArray(views)));
  } catch {
    return {};
  }
}

// A working default rather than null: the sidebar is rendered on its own in
// tests, where the plain list of chats is the right thing to show.
const WorkspaceLayoutContext = createContext<WorkspaceLayoutState>({
  isViewOpen: (_projectId, view) => DEFAULT_VIEWS.includes(view),
  toggleView: () => undefined,
  sidebarRequest: null,
  showInSidebar: () => undefined,
  isTerminalOpen: false,
  toggleTerminal: () => undefined,
});

/** Mounted by the project-workspace module; the sidebar unfolds a project's views from it and the main region opens the terminal panel from it. */
export function WorkspaceLayoutProvider({ children }: { children: ReactNode }) {
  // Shared because chat links and the command palette open views too.
  const [openViews, setOpenViews] = useState<OpenViews>(readStoredOpenViews);
  // An object, so asking for the same folder twice is a new request the tree acts on.
  const [sidebarRequest, setSidebarRequest] = useState<SidebarRequest | null>(null);
  // Whether the plain terminal is docked under the main region; toggled from a project's path row in the sidebar.
  const [isTerminalOpen, setIsTerminalOpen] = useState(false);

  const isViewOpen = useCallback(
    (projectId: string, view: SidebarView) => (openViews[projectId] ?? DEFAULT_VIEWS).includes(view),
    [openViews],
  );

  const updateViews = useCallback((next: OpenViews) => {
    setOpenViews(next);
    try {
      localStorage.setItem(OPEN_VIEWS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // The view still folds when storage is unavailable.
    }
  }, []);

  const toggleView = useCallback((projectId: string, view: SidebarView) => {
    const views = openViews[projectId] ?? DEFAULT_VIEWS;
    updateViews({
      ...openViews,
      [projectId]: views.includes(view) ? views.filter((open) => open !== view) : [...views, view],
    });
  }, [openViews, updateViews]);

  const showInSidebar = useCallback((request: SidebarRequest) => {
    if (!isViewOpen(request.projectId, request.view)) toggleView(request.projectId, request.view);
    setSidebarRequest(request);
  }, [isViewOpen, toggleView]);

  const toggleTerminal = useCallback(() => setIsTerminalOpen((open) => !open), []);

  const value = useMemo(
    () => ({ isViewOpen, toggleView, sidebarRequest, showInSidebar, isTerminalOpen, toggleTerminal }),
    [isViewOpen, toggleView, sidebarRequest, showInSidebar, isTerminalOpen, toggleTerminal],
  );

  return <WorkspaceLayoutContext.Provider value={value}>{children}</WorkspaceLayoutContext.Provider>;
}

export function useWorkspaceLayout(): WorkspaceLayoutState {
  return useContext(WorkspaceLayoutContext);
}

import assert from 'node:assert/strict';

import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, test, vi } from 'vitest';

import type { Project } from '@/shared/types';
import { useProjectsState } from '@/modules/project-workspace/hooks/useProjectsState';

const makeProject = (projectId: string): Project => ({
  projectId, path: `/${projectId}`, fullPath: `/${projectId}`, displayName: projectId,
  isStarred: false, sessions: [], sessionMeta: { hasMore: false, total: 0 },
});
const PROJECTS = [makeProject('first'), makeProject('second')];

vi.mock('@/shared/api', () => ({
  api: {
    projects: () => Promise.resolve({ ok: true, json: async () => PROJECTS }),
    projectTaskmaster: () => Promise.resolve({ ok: false }),
    sessionDetails: () => Promise.resolve({ ok: false }),
  },
}));

const navigate = vi.fn();
const subscribe = () => () => undefined;
const isSessionProcessing = () => false;
const renderState = (isMobile: boolean) => renderHook(() =>
  useProjectsState({ sessionId: undefined, navigate, subscribe, isMobile, isSessionProcessing }));

beforeEach(() => localStorage.clear());

test('desktop opens the last used project, and the first one when there is none', async () => {
  const fresh = renderState(false);
  await waitFor(() => assert.equal(fresh.result.current.selectedProject?.projectId, 'first'));
  act(() => fresh.result.current.sidebarSharedProps.onProjectSelect(PROJECTS[1]));
  fresh.unmount();

  const reopened = renderState(false);
  await waitFor(() => assert.equal(reopened.result.current.selectedProject?.projectId, 'second'));
});

test('neither opening the page nor changing project starts the raw CLI', async () => {
  localStorage.setItem('activeTab', 'shell');
  const { result } = renderState(false);
  await waitFor(() => assert.equal(result.current.selectedProject?.projectId, 'first'));
  assert.equal(result.current.activeTab, 'chat');

  act(() => result.current.setActiveTab('shell'));
  act(() => result.current.sidebarSharedProps.onProjectSelect(PROJECTS[0]));
  assert.equal(result.current.activeTab, 'shell', 'the same project keeps its view');
  act(() => result.current.sidebarSharedProps.onProjectSelect(PROJECTS[1]));
  assert.equal(result.current.activeTab, 'chat');
});

test('mobile still starts at the project list when there are several', async () => {
  const { result } = renderState(true);
  await waitFor(() => assert.equal(result.current.sidebarSharedProps.projects.length, 2));
  assert.equal(result.current.selectedProject, null);
});

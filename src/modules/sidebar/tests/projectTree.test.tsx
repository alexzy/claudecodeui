import assert from 'node:assert/strict';

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { TFunction } from 'i18next';
import type { ComponentProps } from 'react';
import { beforeEach, test, vi } from 'vitest';

import type { ArchivedProjectListItem, ArchivedSessionListItem, Project, SidebarProjectListProps } from '@/shared/types';
import { WorkspaceLayoutProvider } from '@/shared/context/WorkspaceLayoutContext';
import SidebarTree from '@/modules/sidebar/SidebarTree';

vi.mock('@/shared/hooks/useProviderCapabilities', () => ({ useSessionForkingProviders: () => new Set() }));
vi.mock('@/modules/file-tree', () => ({ FileTree: () => <p>file tree</p> }));
vi.mock('@/modules/git-panel', () => ({ GitRepositories: () => <p>git panel</p> }));
const layout = vi.hoisted(() => ({ compact: false }));
vi.mock('@/modules/sidebar/hooks/useCompactSidebar', () => ({ useCompactSidebar: () => layout.compact }));

const t = ((key: string, fallback?: string | { defaultValue?: string }) =>
  typeof fallback === 'string' ? fallback : fallback?.defaultValue ?? key) as TFunction;
const noop = () => undefined;

const makeProject = (id: string, titles: string[]): Project => ({
  projectId: id, displayName: `Name ${id}`, fullPath: `/work/${id}`, path: `/work/${id}`,
  sessions: titles.map((title) => ({ id: `${id}-${title}`, summary: title, __provider: 'claude' })),
  sessionMeta: { total: titles.length, hasMore: false },
}) as Project;
const ONE = makeProject('one', ['Fix login', 'Write docs']);
const TWO = makeProject('two', ['Other work']);

const listProps: SidebarProjectListProps = {
  activeRename: null, activeSessions: new Set(), backgroundSessionIds: new Set(), attentionSessionIds: new Set(),
  onRenameDraftChange: noop, onStartEditingSession: noop, onCancelEditingSession: noop,
  onSaveEditingSession: noop, onArchiveSession: noop, onDeleteSession: noop,
  projects: [ONE, TWO], filteredProjects: [ONE, TWO], selectedProject: ONE, selectedSession: null,
  isLoading: false, loadingProgress: null, isProjectExpanded: () => true,
  initialSessionsLoaded: new Set(['one', 'two']), currentTime: new Date('2026-10-23T12:00:00Z'),
  deletingProjects: new Set(), tasksEnabled: false, mcpServerStatus: {},
  getProjectSessions: (project) => (project.sessions ?? []).map((session) => ({ ...session, __provider: 'claude' })),
  onLoadMoreSessions: noop, loadingMoreProjects: new Set(), isProjectStarred: () => false,
  onToggleProject: noop, onProjectSelect: noop, onToggleStarProject: noop, onStartEditingProject: noop,
  onCancelEditingProject: noop, onSaveProjectName: noop, onDeleteProject: noop, onSessionSelect: noop,
  onNewSession: noop, sessionSelection: null, onSetSessionSelection: noop, onToggleSessionSelected: noop,
  onCancelSessionSelection: noop, onDeleteSelectedSessions: noop, t,
};

const ARCHIVED = { ...makeProject('old', ['Old chat']), isArchived: true } as ArchivedProjectListItem;

type TreeProps = ComponentProps<typeof SidebarTree>;

const renderTree = (overrides: Partial<TreeProps> = {}, listOverrides: Partial<SidebarProjectListProps> = {}) => render(
  <WorkspaceLayoutProvider>
    <SidebarTree
      projects={[ONE, TWO]}
      archivedProjects={[ARCHIVED]}
      runningSessionsCount={0}
      onCreateProject={noop}
      isConversationsOpen={false}
      onConversationsToggle={noop}
      conversationFilter=""
      onConversationFilterChange={noop}
      pins={null}
      conversations={<p>all conversations</p>}
      onRestoreProject={noop}
      archivedSessions={[]}
      onArchivedSessionClick={noop}
      onRestoreArchivedSession={noop}
      onDeleteArchivedSession={noop}
      onConversationSelect={noop}
      listProps={{ ...listProps, isProjectExpanded: (projectId) => projectId === 'one', ...listOverrides }}
      {...overrides}
    />
  </WorkspaceLayoutProvider>,
);
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  localStorage.clear();
  layout.compact = false;
});

test('Projects is open and Conversations folded; each heading folds its own content', () => {
  const toggled = vi.fn();
  renderTree({ onConversationsToggle: toggled });
  assert.ok(screen.getByText('Name one'));
  assert.ok(screen.getByText('(2)'));
  assert.equal(screen.queryByText('all conversations'), null);

  fireEvent.click(button('search.modeProjects'));
  assert.equal(screen.queryByText('Name one'), null);
  fireEvent.click(button('search.modeConversations'));
  assert.equal(toggled.mock.calls.length, 1);

  cleanup();
  renderTree({ isConversationsOpen: true });
  assert.ok(screen.getByText('all conversations'));
  assert.ok(screen.getByText('Name one'));
});

test('an unfolded project shows its path and chats, a folded one only its row', () => {
  renderTree();
  assert.ok(screen.getByText('/work/one'));
  assert.ok(screen.getByText('Fix login'));
  assert.equal(screen.queryByText('/work/two'), null);
  assert.equal(screen.queryByText('Other work'), null);
});

test('chat, files and git unfold side by side and stay as they were after a reload', () => {
  renderTree();
  assert.equal(screen.queryByText('file tree'), null);
  fireEvent.click(button('Files'));
  fireEvent.click(button('Git'));
  assert.ok(screen.getByText('Fix login'));
  assert.ok(screen.getByText('file tree'));
  assert.ok(screen.getByText('git panel'));
  fireEvent.click(button('Chat'));
  assert.equal(screen.queryByText('Fix login'), null);

  cleanup();
  renderTree();
  assert.equal(screen.queryByText('Fix login'), null);
  assert.ok(screen.getByText('git panel'));
});

test('the name of another project opens it in its latest chat, the name of the current one folds it', () => {
  const select = vi.fn(), selectSession = vi.fn(), toggle = vi.fn();
  renderTree({}, { onProjectSelect: select, onSessionSelect: selectSession, onToggleProject: toggle });
  fireEvent.click(screen.getByText('Name two'));
  assert.equal(select.mock.calls[0][0].projectId, 'two');
  assert.equal(selectSession.mock.calls[0][0].id, 'two-Other work');
  assert.deepEqual(toggle.mock.calls, [['two']]);

  fireEvent.click(screen.getByText('Name one'));
  assert.equal(select.mock.calls.length, 1);
  assert.deepEqual(toggle.mock.calls, [['two'], ['one']]);

  // The arrow never changes which project is open.
  fireEvent.click(button('Expand project'));
  assert.equal(select.mock.calls.length, 1);
  assert.deepEqual(toggle.mock.calls.at(-1), ['two']);
});

test('on a phone the name only unfolds a project, since selecting one would close the drawer', () => {
  layout.compact = true;
  const select = vi.fn(), toggle = vi.fn();
  renderTree({}, { onProjectSelect: select, onToggleProject: toggle });
  fireEvent.click(screen.getByText('Name two'));
  assert.deepEqual(toggle.mock.calls, [['two']]);
  assert.equal(select.mock.calls.length, 0);
});

test('the project search narrows the projects and leaves the chats alone', () => {
  renderTree();
  fireEvent.change(screen.getByPlaceholderText('projects.searchPlaceholder'), { target: { value: 'one' } });
  assert.equal(screen.queryByText('Name two'), null);
  assert.ok(screen.getByText('Write docs'));
});

test('New session follows the last session, and is left out of the running filter', () => {
  const started = vi.fn();
  renderTree({}, { onNewSession: started, activeSessions: new Set(['one-Write docs']) });
  const newSession = button('sessions.newSession');
  assert.ok(screen.getByText('Write docs').compareDocumentPosition(newSession) & Node.DOCUMENT_POSITION_FOLLOWING);
  fireEvent.click(newSession);
  assert.equal(started.mock.calls[0][0].projectId, 'one');

  fireEvent.click(button('Running sessions'));
  assert.ok(screen.getByText('Write docs'));
  assert.equal(screen.queryByText('Fix login'), null);
  assert.equal(screen.queryByRole('button', { name: 'sessions.newSession' }), null);
});

test('the archive filter lists only the archived sessions of that project', () => {
  const archived = (projectId: string, sessionTitle: string) => ({
    sessionId: sessionTitle, sessionTitle, projectId, provider: 'claude', projectDisplayName: projectId, projectPath: `/work/${projectId}`,
  }) as unknown as ArchivedSessionListItem;
  renderTree({ archivedSessions: [archived('one', 'Kept'), archived('two', 'Elsewhere')] });
  fireEvent.click(button('Archived sessions'));
  assert.ok(screen.getByText('Kept'));
  assert.equal(screen.queryByText('Elsewhere'), null);
  assert.equal(screen.queryByText('Fix login'), null);
});

test('a project row shows what its sessions are doing, attention before running', () => {
  renderTree({}, {
    isProjectExpanded: () => false,
    activeSessions: new Set(['one-Fix login', 'two-Other work']),
    attentionSessionIds: new Set(['one-Write docs']),
  });
  assert.equal(screen.getAllByRole('img', { name: 'A session needs your attention' }).length, 1);
  assert.equal(screen.getAllByRole('img', { name: 'A session is running' }).length, 1);
});

test('renaming a project edits its name in the row', () => {
  const change = vi.fn(), save = vi.fn();
  renderTree({}, {
    activeRename: { target: 'project', id: 'two', draft: 'Draft' }, onRenameDraftChange: change, onSaveProjectName: save,
  });
  const input = screen.getByDisplayValue('Draft');
  fireEvent.change(input, { target: { value: 'Better' } });
  assert.deepEqual(change.mock.calls, [['Better']]);
  fireEvent.keyDown(input, { key: 'Enter' });
  assert.deepEqual(save.mock.calls, [['two', 'Draft']]);
});

test('the archive toggle lists archived projects, which restore from there', async () => {
  const restore = vi.fn();
  renderTree({ onRestoreProject: restore });
  assert.equal(screen.queryByText('Name old'), null);
  fireEvent.click(button('Archived projects'));
  await waitFor(() => assert.ok(screen.getByText('Name old')));
  assert.equal(screen.queryByText('Name one'), null);
  fireEvent.click(button('Restore workspace'));
  assert.deepEqual(restore.mock.calls, [['old']]);
});

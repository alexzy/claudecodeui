import { useEffect, useState } from 'react';
import { Activity, Archive, CheckSquare } from 'lucide-react';

import type { ArchivedSessionListItem, ConversationSelectHandler, Project, SidebarProjectListProps } from '@/shared/types';
import { useConversationSearch } from '@/modules/sidebar/hooks/useConversationSearch';
import SidebarArchivedSessions from '@/modules/sidebar/SidebarArchivedSessions';
import SidebarIconButton from '@/modules/sidebar/SidebarIconButton';
import SidebarProjectSessions from '@/modules/sidebar/SidebarProjectSessions';
import SidebarSearchInput from '@/modules/sidebar/SidebarSearchInput';
import SidebarSearchResults from '@/modules/sidebar/SidebarSearchResults';

type SidebarProjectChatsProps = {
  project: Project;
  /** An archived project's sessions came with it; the server neither pages nor searches them. */
  isProjectArchived: boolean;
  /** The sessions archived one by one, not those of an archived project. */
  archivedSessions: ArchivedSessionListItem[];
  onArchivedSessionClick: (session: ArchivedSessionListItem) => void;
  onRestoreArchivedSession: (sessionId: string) => void;
  onDeleteArchivedSession: (session: ArchivedSessionListItem) => void;
  onConversationSelect: ConversationSelectHandler;
  listProps: SidebarProjectListProps;
};

/** Rendered by SidebarProjectNode under a project's Chat row: search, filters, the project's sessions and New session. */
export default function SidebarProjectChats({
  project,
  isProjectArchived,
  archivedSessions,
  onArchivedSessionClick,
  onRestoreArchivedSession,
  onDeleteArchivedSession,
  onConversationSelect,
  listProps,
}: SidebarProjectChatsProps) {
  const { activeSessions, activeRename, sessionSelection, t } = listProps;
  const { projectId } = project;
  const [searchFilter, setSearchFilter] = useState('');
  // Follows the box with a delay, so the server is not asked on every key.
  const [searchedQuery, setSearchedQuery] = useState('');
  // Which sessions are listed; one value, because running and archived exclude each other.
  const [filter, setFilter] = useState<'all' | 'running' | 'archived'>('all');

  useEffect(() => {
    const timeout = setTimeout(() => setSearchedQuery(searchFilter.trim()), 300);
    return () => clearTimeout(timeout);
  }, [searchFilter]);

  const query = searchFilter.trim().toLowerCase();
  const { conversationResults, isSearching, searchProgress } = useConversationSearch(
    filter === 'all' && !isProjectArchived ? searchedQuery : '',
    projectId,
  );

  const allSessions = listProps.getProjectSessions(project);
  const sessions = allSessions.filter((session) =>
    (filter !== 'running' || activeSessions.has(session.id))
    && (!query || String(session.summary || session.name || '').toLowerCase().includes(query)));
  const sessionRename = activeRename?.target === 'session' && activeRename.projectId === projectId ? activeRename : null;
  const selectedSessionIds = sessionSelection?.projectId === projectId ? sessionSelection.sessionIds : null;

  const toggleFilter = (next: 'running' | 'archived') => {
    listProps.onCancelSessionSelection();
    setFilter(filter === next ? 'all' : next);
  };

  const toggleSelecting = () => {
    if (selectedSessionIds) {
      listProps.onCancelSessionSelection();
      return;
    }
    // Only the plain list has rows to tick.
    setFilter('all');
    setSearchFilter('');
    listProps.onSetSessionSelection({ projectId, sessionIds: new Set() });
  };

  return (
    <div>
      <SidebarSearchInput
        value={searchFilter}
        onChange={setSearchFilter}
        placeholder={t('search.projectSessionsPlaceholder', 'Search sessions...')}
        clearLabel={t('tooltips.clearSearch')}
        actions={(
          <>
            <SidebarIconButton
              icon={Activity}
              label={t('search.runningTooltip', 'Running sessions')}
              isPressed={filter === 'running'}
              badge={allSessions.filter(({ id }) => activeSessions.has(id)).length}
              onClick={() => toggleFilter('running')}
            />
            <SidebarIconButton
              icon={Archive}
              label={t('projectTree.archivedSessions', { defaultValue: 'Archived sessions' })}
              isPressed={filter === 'archived'}
              onClick={() => toggleFilter('archived')}
            />
            {!isProjectArchived && (
              <SidebarIconButton
                icon={CheckSquare}
                label={t('sessions.select')}
                isPressed={selectedSessionIds !== null}
                onClick={toggleSelecting}
              />
            )}
          </>
        )}
      />

      {filter === 'archived' ? (
        <SidebarArchivedSessions
          sessions={archivedSessions.filter(({ sessionTitle }) => sessionTitle.toLowerCase().includes(query))}
          currentTime={listProps.currentTime}
          onOpen={onArchivedSessionClick}
          onRestore={onRestoreArchivedSession}
          onDelete={onDeleteArchivedSession}
          t={t}
        />
      ) : filter === 'running' && sessions.length === 0 ? (
        <p className="px-3 py-4 text-center text-xs text-muted-foreground">
          {t('running.emptyTitle', { defaultValue: 'No sessions running' })}
        </p>
      ) : query.length >= 2 && conversationResults ? (
        // Until the search answers, the loaded sessions narrowed by title stand in.
        <SidebarSearchResults
          conversationResults={conversationResults}
          isSearching={isSearching}
          searchProgress={searchProgress}
          currentTime={listProps.currentTime}
          showProjects={false}
          onConversationResultClick={onConversationSelect}
          t={t}
        />
      ) : (
        // The list draws its own rail for a project row right above it; here the Chat row is.
        <div className="[&>div]:ml-0 [&>div]:border-l-0 [&>div]:pl-0">
          <SidebarProjectSessions
            project={project}
            isExpanded
            includeOffPagePins={!query && filter === 'all'}
            newSessionPlacement={filter === 'all' ? 'last' : 'none'}
            sessions={sessions}
            selectedSession={listProps.selectedSession}
            initialSessionsLoaded={isProjectArchived || listProps.initialSessionsLoaded.has(projectId)}
            hasMoreSessions={filter === 'all' && !isProjectArchived && Boolean(project.sessionMeta?.hasMore)}
            isLoadingMoreSessions={listProps.loadingMoreProjects.has(projectId)}
            activeSessions={activeSessions}
            backgroundSessionIds={listProps.backgroundSessionIds}
            attentionSessionIds={listProps.attentionSessionIds}
            currentTime={listProps.currentTime}
            sessionRenameId={sessionRename?.id ?? null}
            sessionRenameDraft={sessionRename?.draft ?? ''}
            onRenameDraftChange={listProps.onRenameDraftChange}
            onStartEditingSession={listProps.onStartEditingSession}
            onCancelEditingSession={listProps.onCancelEditingSession}
            onSaveEditingSession={listProps.onSaveEditingSession}
            onProjectSelect={listProps.onProjectSelect}
            onSessionSelect={listProps.onSessionSelect}
            onArchiveSession={listProps.onArchiveSession}
            onDeleteSession={listProps.onDeleteSession}
            onForkSession={listProps.onForkSession}
            onLoadMoreSessions={listProps.onLoadMoreSessions}
            onNewSession={listProps.onNewSession}
            selectedSessionIds={selectedSessionIds}
            onSetSessionSelection={listProps.onSetSessionSelection}
            onToggleSessionSelected={listProps.onToggleSessionSelected}
            onCancelSessionSelection={listProps.onCancelSessionSelection}
            onDeleteSelectedSessions={listProps.onDeleteSelectedSessions}
            t={t}
          />
        </div>
      )}
    </div>
  );
}

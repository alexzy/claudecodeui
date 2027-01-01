import { useEffect } from 'react';
import type { TFunction } from 'i18next';

import { getPageTitle } from '@/shared/utils';
import type { ArchivedProjectListItem, ArchivedSessionListItem, ConversationSearchResults, Project, RecentConversationListItem, ReleaseInfo, SearchProgress, SidebarProjectListProps, SidebarSearchMode } from '@/shared/types';
import SidebarFooter from '@/modules/sidebar/SidebarFooter';
import SidebarHeader from '@/modules/sidebar/SidebarHeader';
import SidebarTree from '@/modules/sidebar/SidebarTree';
import SidebarSearchResults from '@/modules/sidebar/SidebarSearchResults';
import SidebarRecentConversations from '@/modules/sidebar/SidebarRecentConversations';
import SidebarPinnedSessions from '@/modules/sidebar/SidebarPinnedSessions';

type SidebarContentProps = {
  isPWA: boolean;
  isMobile: boolean;
  /** In display order: starred first, then the chosen sort. */
  sortedProjects: Project[];
  runningSessionsCount: number;
  /** The archive without the search applied, which only concerns Conversations. */
  allArchivedProjects: ArchivedProjectListItem[];
  allArchivedSessions: ArchivedSessionListItem[];
  recentConversations: RecentConversationListItem[];
  recentConversationsTotal: number;
  recentConversationsHasMore: boolean;
  isRecentConversationsLoading: boolean;
  isLoadingMoreRecentConversations: boolean;
  recentConversationsError: boolean;
  searchFilter: string;
  onSearchFilterChange: (value: string) => void;
  onClearSearchFilter: () => void;
  searchMode: SidebarSearchMode;
  onSearchModeChange: (mode: SidebarSearchMode) => void;
  conversationResults: ConversationSearchResults | null;
  isSearching: boolean;
  searchProgress: SearchProgress | null;
  onRestoreArchivedProject: (projectId: string) => void;
  onLoadMoreRecentConversations: () => void;
  onRetryRecentConversations: () => void;
  onArchivedSessionClick: (session: ArchivedSessionListItem) => void;
  onRestoreArchivedSession: (sessionId: string) => void;
  onDeleteArchivedSession: (session: ArchivedSessionListItem) => void;
  // Conversation result clicks pass back the DB projectId (or null when the
  // server couldn't resolve it). Consumers must handle the null case.
  onConversationResultClick: (projectId: string | null, sessionId: string, provider: string, messageTimestamp?: string | null, messageSnippet?: string | null) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  onCreateProject: () => void;
  onCollapseSidebar: () => void;
  updateAvailable: boolean;
  restartRequired: boolean;
  releaseInfo: ReleaseInfo | null;
  latestVersion: string | null;
  currentVersion: string;
  onShowVersionModal: () => void;
  onShowSettings: () => void;
  projectListProps: SidebarProjectListProps;
  t: TFunction;
};

/** Rendered by Sidebar as the expanded panel body: header, project list, conversation/archive search results, recent conversations and footer. */
export default function SidebarContent({
  isPWA,
  isMobile,
  sortedProjects,
  runningSessionsCount,
  allArchivedProjects,
  allArchivedSessions,
  recentConversations,
  recentConversationsTotal,
  recentConversationsHasMore,
  isRecentConversationsLoading,
  isLoadingMoreRecentConversations,
  recentConversationsError,
  searchFilter,
  onSearchFilterChange,
  onClearSearchFilter,
  searchMode,
  onSearchModeChange,
  conversationResults,
  isSearching,
  searchProgress,
  onRestoreArchivedProject,
  onLoadMoreRecentConversations,
  onRetryRecentConversations,
  onArchivedSessionClick,
  onRestoreArchivedSession,
  onDeleteArchivedSession,
  onConversationResultClick,
  onRefresh,
  isRefreshing,
  onCreateProject,
  onCollapseSidebar,
  updateAvailable,
  restartRequired,
  releaseInfo,
  latestVersion,
  currentVersion,
  onShowVersionModal,
  onShowSettings,
  projectListProps,
  t,
}: SidebarContentProps) {
  const pageTitle = getPageTitle(projectListProps.selectedProject, projectListProps.selectedSession);

  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);

  const showConversationSearch = searchMode === 'conversations' && searchFilter.trim().length >= 2;
  const showPinsAboveLists = (searchMode === 'projects' || searchMode === 'conversations') && !searchFilter.trim();
  const searchResults = (
    <SidebarSearchResults
      conversationResults={conversationResults}
      isSearching={isSearching}
      searchProgress={searchProgress}
      currentTime={projectListProps.currentTime}
      showProjects
      onConversationResultClick={onConversationResultClick}
      t={t}
    />
  );
  const recents = (
    <SidebarRecentConversations
      excludePinned={!searchFilter.trim()}
      conversations={recentConversations}
      total={recentConversationsTotal}
      hasMore={recentConversationsHasMore}
      isLoading={isRecentConversationsLoading}
      isLoadingMore={isLoadingMoreRecentConversations}
      hasError={recentConversationsError}
      selectedSession={projectListProps.selectedSession}
      currentTime={projectListProps.currentTime}
      sessionActions={projectListProps}
      onConversationSelect={onConversationResultClick}
      onLoadMore={onLoadMoreRecentConversations}
      onRetry={onRetryRecentConversations}
      t={t}
    />
  );
  const pins = (showPinsAboveLists || showConversationSearch) && (
    <SidebarPinnedSessions
      showSessions={showPinsAboveLists && searchMode === 'conversations'}
      selectedSession={projectListProps.selectedSession}
      currentTime={projectListProps.currentTime}
      sessionActions={projectListProps}
      onConversationSelect={onConversationResultClick}
      t={t}
    />
  );
  const isRenamingOnMobile = isMobile && projectListProps.activeRename !== null;

  return (
    <div
      className="flex h-full flex-col bg-background/80 backdrop-blur-sm md:w-full md:select-none"
      style={{}}
    >
      <SidebarHeader
        isPWA={isPWA}
        isMobile={isMobile}
        onRefresh={onRefresh}
        isRefreshing={isRefreshing}
        onCollapseSidebar={onCollapseSidebar}
        t={t}
      />

      <SidebarTree
        projects={sortedProjects}
        archivedProjects={allArchivedProjects}
        runningSessionsCount={runningSessionsCount}
        onCreateProject={onCreateProject}
        isConversationsOpen={searchMode === 'conversations'}
        onConversationsToggle={() => {
          onClearSearchFilter();
          onSearchModeChange(searchMode === 'conversations' ? 'projects' : 'conversations');
        }}
        conversationFilter={searchFilter}
        onConversationFilterChange={onSearchFilterChange}
        pins={pins}
        conversations={showConversationSearch ? searchResults : recents}
        onRestoreProject={onRestoreArchivedProject}
        archivedSessions={allArchivedSessions}
        onArchivedSessionClick={onArchivedSessionClick}
        onRestoreArchivedSession={onRestoreArchivedSession}
        onDeleteArchivedSession={onDeleteArchivedSession}
        onConversationSelect={onConversationResultClick}
        listProps={projectListProps}
      />

      {!isRenamingOnMobile && (
        <SidebarFooter
          updateAvailable={updateAvailable}
          restartRequired={restartRequired}
          releaseInfo={releaseInfo}
          latestVersion={latestVersion}
          currentVersion={currentVersion}
          onShowVersionModal={onShowVersionModal}
          onShowSettings={onShowSettings}
          t={t}
        />
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { Archive, Folder, MessageSquare, Plus } from 'lucide-react';

import { useAccountAccess } from '@/modules/auth';
import type { ArchivedProjectListItem, Project } from '@/shared/types';
import { useWorkspaceLayout } from '@/shared/context/WorkspaceLayoutContext';
import { ScrollArea } from '@/shared/ui';
import SidebarIconButton from '@/modules/sidebar/SidebarIconButton';
import SidebarProjectNode from '@/modules/sidebar/SidebarProjectNode';
import SidebarProjectsState from '@/modules/sidebar/SidebarProjectsState';
import SidebarSearchInput from '@/modules/sidebar/SidebarSearchInput';
import SidebarSectionRow from '@/modules/sidebar/SidebarSectionRow';
import { filterProjects } from '@/modules/sidebar/utils/sidebarProjectFormatting';

const MOD_KEY =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

type SidebarDesktopTreeProps = Pick<
  ComponentProps<typeof SidebarProjectNode>,
  'onRestoreProject' | 'archivedSessions' | 'onArchivedSessionClick' | 'onRestoreArchivedSession'
  | 'onDeleteArchivedSession' | 'onConversationSelect' | 'listProps'
> & {
  /** In display order: starred first, then the chosen sort. */
  projects: Project[];
  archivedProjects: ArchivedProjectListItem[];
  runningSessionsCount: number;
  onCreateProject: () => void;
  isConversationsOpen: boolean;
  onConversationsToggle: () => void;
  conversationFilter: string;
  onConversationFilterChange: (value: string) => void;
  /** The pinned conversations; while Conversations is folded only what went wrong with them. */
  pins: ReactNode;
  /** The conversation list, or its search results. */
  conversations: ReactNode;
};

/**
 * Rendered by SidebarContent on desktop: every project with what belongs to it,
 * then the conversations of all projects. The headings stick while their content
 * scrolls, so it stays visible what one is in.
 */
export default function SidebarDesktopTree({
  projects,
  archivedProjects,
  runningSessionsCount,
  onCreateProject,
  isConversationsOpen,
  onConversationsToggle,
  conversationFilter,
  onConversationFilterChange,
  pins,
  conversations,
  archivedSessions,
  listProps,
  ...nodeProps
}: SidebarDesktopTreeProps) {
  const { t, onProjectSelect, onSessionSelect, getProjectSessions, isProjectExpanded, onToggleProject } = listProps;
  const { sidebarRequest } = useWorkspaceLayout();
  const { isAdmin } = useAccountAccess();
  // Projects is where one starts, so it is open on every load; Conversations is not.
  const [isProjectsOpen, setIsProjectsOpen] = useState(true);
  // Lists the archive in place of the active projects.
  const [showsArchive, setShowsArchive] = useState(false);
  const [projectFilter, setProjectFilter] = useState('');
  // The last request acted on, so folding the project afterwards sticks.
  const [handledRequest, setHandledRequest] = useState(sidebarRequest);

  // A folder link or the command palette asked for a view: unfold the way to it.
  useEffect(() => {
    if (!sidebarRequest || sidebarRequest === handledRequest) return;
    setHandledRequest(sidebarRequest);
    setIsProjectsOpen(true);
    setProjectFilter('');
    setShowsArchive(archivedProjects.some(({ projectId }) => projectId === sidebarRequest.projectId));
    if (!isProjectExpanded(sidebarRequest.projectId)) onToggleProject(sidebarRequest.projectId);
  }, [archivedProjects, handledRequest, isProjectExpanded, onToggleProject, sidebarRequest]);

  // Lands in the project's latest chat, where work most likely continues.
  const switchProject = useCallback((project: Project) => {
    onProjectSelect(project);
    const [latestSession] = getProjectSessions(project);
    if (latestSession) onSessionSelect(latestSession, project.projectId);
  }, [getProjectSessions, onProjectSelect, onSessionSelect]);

  const listedProjects: Project[] = filterProjects(showsArchive ? archivedProjects : projects, projectFilter);
  const archiveLabel = t('projectTree.archivedProjects', { defaultValue: 'Archived projects' });

  return (
    <ScrollArea className="flex-1 overscroll-contain px-2">
      <div className="sticky top-0 z-20 bg-background">
        <SidebarSectionRow
          icon={Folder}
          label={(
            <>
              {t('search.modeProjects')}
              {runningSessionsCount > 0 && (
                <span
                  title={t('search.runningTooltip', 'Running sessions')}
                  className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400"
                >
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                  {runningSessionsCount}
                </span>
              )}
            </>
          )}
          isExpanded={isProjectsOpen}
          onToggle={() => setIsProjectsOpen(!isProjectsOpen)}
        />
      </div>
      {isProjectsOpen && (
        <div className="pb-1">
          <SidebarSearchInput
            value={projectFilter}
            onChange={setProjectFilter}
            placeholder={showsArchive ? archiveLabel : t('projects.searchPlaceholder')}
            clearLabel={t('tooltips.clearSearch')}
            hint={(
              <kbd
                aria-hidden
                title={t('tooltips.openCommandPalette')}
                className="absolute right-2 top-1/2 inline-flex -translate-y-1/2 gap-0.5 rounded border border-border/60 bg-muted/40 px-1 py-0.5 font-mono text-[10px] text-muted-foreground"
              >
                {MOD_KEY}<span>K</span>
              </kbd>
            )}
            actions={(
              <>
                <SidebarIconButton icon={Archive} label={archiveLabel} isPressed={showsArchive} onClick={() => setShowsArchive(!showsArchive)} />
                {isAdmin && <SidebarIconButton icon={Plus} label={t('tooltips.createProject')} onClick={onCreateProject} />}
              </>
            )}
          />
          {!isConversationsOpen && pins}
          {showsArchive && listedProjects.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground">
              {t('projectTree.noArchivedProjects', { defaultValue: 'No archived projects' })}
            </p>
          ) : listProps.isLoading || listedProjects.length === 0 ? (
            <SidebarProjectsState
              isLoading={listProps.isLoading}
              loadingProgress={listProps.loadingProgress}
              projectsCount={projects.length}
              filteredProjectsCount={listedProjects.length}
              t={t}
            />
          ) : listedProjects.map((project) => (
            <SidebarProjectNode
              key={project.projectId}
              {...nodeProps}
              project={project}
              isArchived={showsArchive}
              isExpanded={isProjectExpanded(project.projectId)}
              archivedSessions={archivedSessions.filter(({ projectId }) => projectId === project.projectId)}
              onProjectSwitch={switchProject}
              listProps={listProps}
            />
          ))}
        </div>
      )}

      {/* Sticks to both ends, so it can be reached however far the projects reach. */}
      <div className="sticky bottom-0 top-0 z-20 bg-background">
        <SidebarSectionRow
          icon={MessageSquare}
          label={t('search.modeConversations')}
          isExpanded={isConversationsOpen}
          onToggle={onConversationsToggle}
        />
      </div>
      {isConversationsOpen && (
        <div className="pb-2">
          <SidebarSearchInput
            value={conversationFilter}
            onChange={onConversationFilterChange}
            placeholder={t('search.conversationsPlaceholder')}
            clearLabel={t('tooltips.clearSearch')}
          />
          {pins}
          {conversations}
        </div>
      )}
    </ScrollArea>
  );
}

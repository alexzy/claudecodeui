import { useState } from 'react';
import { Check, ChevronRight, Copy, Edit3, Folder, GitBranch, MessageSquare, RotateCcw, Star, Terminal, Trash2, X } from 'lucide-react';

import { useAccountAccess } from '@/modules/auth';
import { IconButton } from '@/shared/ui';
import type { ArchivedSessionListItem, ConversationSelectHandler, Project, SidebarProjectListProps } from '@/shared/types';
import { useWorkspaceLayout } from '@/shared/context/WorkspaceLayoutContext';
import { cn, copyTextToClipboard } from '@/shared/utils';
import { useCompactSidebar } from '@/modules/sidebar/hooks/useCompactSidebar';
import SidebarProjectChats from '@/modules/sidebar/SidebarProjectChats';
import SidebarSectionRow from '@/modules/sidebar/SidebarSectionRow';
import SidebarWorkspacePane from '@/modules/sidebar/SidebarWorkspacePane';

type SidebarProjectNodeProps = {
  project: Project;
  isArchived: boolean;
  isExpanded: boolean;
  /** Selects the project and lands in its latest session. */
  onProjectSwitch: (project: Project) => void;
  onRestoreProject: (projectId: string) => void;
  archivedSessions: ArchivedSessionListItem[];
  onArchivedSessionClick: (session: ArchivedSessionListItem) => void;
  onRestoreArchivedSession: (sessionId: string) => void;
  onDeleteArchivedSession: (session: ArchivedSessionListItem) => void;
  onConversationSelect: ConversationSelectHandler;
  listProps: SidebarProjectListProps;
};

/** Rendered by SidebarTree for each project: its row, and unfolded its path, chats, files and source control along one rail. */
export default function SidebarProjectNode({
  project,
  isArchived,
  isExpanded,
  onProjectSwitch,
  onRestoreProject,
  archivedSessions,
  onArchivedSessionClick,
  onRestoreArchivedSession,
  onDeleteArchivedSession,
  onConversationSelect,
  listProps,
}: SidebarProjectNodeProps) {
  const { selectedProject, activeRename, activeSessions, backgroundSessionIds, attentionSessionIds, t } = listProps;
  const { projectId } = project;
  const { isAdmin, allowShell } = useAccountAccess();
  const { isViewOpen, toggleView, isTerminalOpen, toggleTerminal } = useWorkspaceLayout();
  // Shows a tick in place of the copy icon for a moment, the only sign that copying worked.
  const [hasCopied, setHasCopied] = useState(false);
  const isCompact = useCompactSidebar();
  const isSelected = selectedProject?.projectId === projectId;
  const isStarred = listProps.isProjectStarred(projectId);
  const rename = activeRename?.target === 'project' && activeRename.id === projectId ? activeRename : null;
  const sessions = listProps.getProjectSessions(project);
  const sessionCount = Number(project.sessionMeta?.total ?? sessions.length);
  const terminalLabel = t('common:tabs.terminal', { defaultValue: 'Terminal' });
  const isTerminalHere = isSelected && isTerminalOpen;

  // What needs a look comes first, then work in progress, then what a finished turn left running.
  const status = sessions.some(({ id }) => attentionSessionIds.has(id))
    ? { color: 'bg-amber-500', label: t('projectTree.needsAttention', { defaultValue: 'A session needs your attention' }) }
    : sessions.some(({ id }) => activeSessions.has(id) && !backgroundSessionIds.has(id))
      ? { color: 'bg-green-500', label: t('projectTree.running', { defaultValue: 'A session is running' }) }
      : sessions.some(({ id }) => backgroundSessionIds.has(id))
        ? { color: 'bg-purple-500', label: t('projectTree.background', { defaultValue: 'Background work is running' }) }
        : null;

  const toggle = () => listProps.onToggleProject(projectId);

  // The name opens the project; once open it folds it, like the arrow always does.
  // Selecting a project would close the phone's drawer, so there the name only unfolds it:
  // what is then picked inside selects the project.
  const handleNameClick = () => {
    if (isSelected || isCompact) {
      toggle();
      return;
    }
    onProjectSwitch(project);
    if (!isExpanded) toggle();
  };

  const copyPath = async () => {
    if (!(await copyTextToClipboard(project.fullPath))) return;
    setHasCopied(true);
    setTimeout(() => setHasCopied(false), 1500);
  };

  // The panel shows the selected project's terminal, so another project is selected first.
  const handleTerminalClick = () => {
    if (!isSelected) onProjectSwitch(project);
    if (isSelected || !isTerminalOpen) toggleTerminal();
  };

  return (
    <div className={cn(listProps.deletingProjects.has(projectId) && 'pointer-events-none opacity-50')}>
      <div className="sticky top-8 z-10 max-md:top-11 bg-background">
        <div
          className={cn(
            'group flex h-8 max-md:h-11 items-center rounded-lg pl-1 transition-colors',
            isSelected ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
          )}
        >
          {/* Project names, stars and the archive are shared by every account, so only administrators change them. */}
          {isArchived || !isAdmin ? (
            <Folder className="mx-1.5 h-3 w-3 shrink-0 text-muted-foreground" />
          ) : (
            <button
              type="button"
              aria-pressed={isStarred}
              title={isStarred ? t('tooltips.removeFromFavorites') : t('tooltips.addToFavorites')}
              onClick={() => listProps.onToggleStarProject(projectId)}
              className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded max-md:h-10 max-md:w-8', !isStarred && 'opacity-40 hover:opacity-100')}
            >
              <Star className={cn('h-3 w-3', isStarred ? 'fill-current text-yellow-600 dark:text-yellow-400' : 'text-muted-foreground')} />
            </button>
          )}

          {rename ? (
            <>
              <input
                type="text"
                autoFocus
                value={rename.draft}
                placeholder={t('projects.projectNamePlaceholder')}
                onChange={(event) => listProps.onRenameDraftChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) listProps.onSaveProjectName(projectId, rename.draft);
                  if (event.key === 'Escape') {
                    // Cancelling the rename must not also close the code editor.
                    event.stopPropagation();
                    listProps.onCancelEditingProject();
                  }
                }}
                className="h-6 min-w-0 flex-1 rounded border border-border bg-background px-1.5 text-sm text-foreground"
              />
              <IconButton icon={Check} label={t('tooltips.save')} onClick={() => listProps.onSaveProjectName(projectId, rename.draft)} />
              <IconButton icon={X} label={t('tooltips.cancel')} onClick={listProps.onCancelEditingProject} />
            </>
          ) : (
            <>
              <button
                type="button"
                title={project.fullPath}
                onClick={handleNameClick}
                className="flex h-full min-w-0 flex-1 items-center gap-1 px-1 text-left text-sm"
              >
                <span className="truncate">{project.displayName}</span>
                <span className="shrink-0 text-xs text-muted-foreground">({sessionCount})</span>
                {status && (
                  <span role="img" aria-label={status.label} title={status.label} className={cn('ml-1 h-2 w-2 shrink-0 animate-pulse rounded-full', status.color)} />
                )}
              </button>
              {!isAdmin ? null : isArchived ? (
                <IconButton
                  icon={RotateCcw}
                  label={t('archived.restoreProject', 'Restore workspace')}
                  onClick={() => onRestoreProject(projectId)}
                />
              ) : (
                // Take no room until the row is pointed at, so names are cut as late as possible.
                // On a phone there is no pointing, so they wait for the project to be unfolded.
                <span className={cn('hidden shrink-0 md:focus-within:flex md:group-hover:flex md:[@media(hover:none)]:flex', isExpanded && 'max-md:flex')}>
                  <IconButton icon={Edit3} label={t('tooltips.renameProject')} onClick={() => listProps.onStartEditingProject(project)} className="w-6" />
                  <IconButton icon={Trash2} label={t('tooltips.deleteProject')} onClick={() => listProps.onDeleteProject(project)} className="w-6 text-red-600 hover:text-red-600 dark:text-red-400" />
                </span>
              )}
            </>
          )}
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-label={isExpanded
              ? t('projectTree.collapse', { defaultValue: 'Collapse project' })
              : t('projectTree.expand', { defaultValue: 'Expand project' })}
            onClick={toggle}
            className="flex h-full w-8 shrink-0 max-md:w-10 items-center justify-center pr-1 text-muted-foreground hover:text-foreground"
          >
            <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', isExpanded && 'rotate-90')} />
          </button>
        </div>
      </div>

      {/* The rail hangs from the star: what is along it belongs to this project. */}
      {isExpanded && (
        <div className="mb-1 ml-4 border-l border-border pl-1.5 max-md:ml-2.5 max-md:pl-1">
          <div className="flex h-8 items-center pl-2.5 max-md:h-10">
            <button
              type="button"
              title={`${project.fullPath}\n${t('projectTree.copyPath', { defaultValue: 'Click to copy' })}`}
              onClick={() => void copyPath()}
              className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left text-xs text-muted-foreground hover:text-foreground"
            >
              {/* Right-to-left puts the ellipsis at the start; the inner element keeps the path itself in order. */}
              <span dir="rtl" className="min-w-0 truncate"><bdi dir="ltr">{project.fullPath}</bdi></span>
              {hasCopied ? <Check className="h-3 w-3 shrink-0 text-green-600" /> : <Copy className="h-3 w-3 shrink-0 opacity-60" />}
            </button>
            {allowShell && (
              <IconButton icon={Terminal} label={terminalLabel} isPressed={isTerminalHere} onClick={handleTerminalClick} />
            )}
          </div>

          <SidebarSectionRow
            icon={MessageSquare}
            label={t('common:tabs.chat', { defaultValue: 'Chat' })}
            isExpanded={isViewOpen(projectId, 'chat')}
            onToggle={() => toggleView(projectId, 'chat')}
          />
          {isViewOpen(projectId, 'chat') && (
            <div className="mb-1 ml-4 border-l border-border pl-1.5 max-md:ml-2.5 max-md:pl-1">
              <SidebarProjectChats
                project={project}
                isProjectArchived={isArchived}
                archivedSessions={archivedSessions}
                onArchivedSessionClick={onArchivedSessionClick}
                onRestoreArchivedSession={onRestoreArchivedSession}
                onDeleteArchivedSession={onDeleteArchivedSession}
                onConversationSelect={onConversationSelect}
                listProps={listProps}
              />
            </div>
          )}

          {(['files', 'git'] as const).map((view) => (
            <div key={view}>
              <SidebarSectionRow
                icon={view === 'files' ? Folder : GitBranch}
                label={view === 'files' ? t('common:tabs.files', { defaultValue: 'Files' }) : 'Git'}
                isExpanded={isViewOpen(projectId, view)}
                onToggle={() => toggleView(projectId, view)}
              />
              <div className={cn('ml-4 border-l border-border pl-1.5 max-md:ml-2.5 max-md:pl-1', isViewOpen(projectId, view) && 'mb-1')}>
                <SidebarWorkspacePane
                  view={view}
                  isOpen={isViewOpen(projectId, view)}
                  project={project}
                  isProjectSelected={isSelected}
                  onProjectSwitch={onProjectSwitch}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


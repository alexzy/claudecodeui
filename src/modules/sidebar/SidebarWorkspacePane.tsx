import { memo, useState } from 'react';

import { usePaletteOps } from '@/modules/command-palette';
import { FileTree } from '@/modules/file-tree';
import { GitRepositories } from '@/modules/git-panel';
import { useWorkspaceLayout } from '@/shared/context/WorkspaceLayoutContext';
import type { FileDiffInfo, Project } from '@/shared/types';

type SidebarWorkspacePaneProps = {
  view: 'files' | 'git';
  isOpen: boolean;
  project: Project;
  isProjectSelected: boolean;
  /** Makes a project the one the main region works in. */
  onProjectSwitch: (project: Project) => void;
};

/** Rendered by SidebarProjectNode under a project's Files and Git rows. */
function SidebarWorkspacePane({ view, isOpen, project, isProjectSelected, onProjectSwitch }: SidebarWorkspacePaneProps) {
  const paletteOps = usePaletteOps();
  const { sidebarRequest } = useWorkspaceLayout();
  // Once opened the tree stays mounted, so its unfolded folders survive folding the row.
  const [hasOpened, setHasOpened] = useState(isOpen);
  if (isOpen && !hasOpened) setHasOpened(true);

  const openFile = (path: string, diffInfo?: FileDiffInfo) => {
    if (isProjectSelected) {
      paletteOps.openWorkspaceFile(path, diffInfo);
      return;
    }
    // The editor belongs to the selected project, so it can only take the file once that has changed.
    onProjectSwitch(project);
    setTimeout(() => paletteOps.openWorkspaceFile(path, diffInfo));
  };

  if (view === 'files') {
    return hasOpened && (
      <div className={isOpen ? undefined : 'hidden'}>
        <FileTree
          selectedProject={project}
          onFileOpen={openFile}
          revealDirectory={sidebarRequest?.projectId === project.projectId ? sidebarRequest.directory : null}
          isDocked
        />
      </div>
    );
  }

  return isOpen && (
    // The panel's mobile layout is its compact one, which is what a narrow sidebar needs.
    <GitRepositories
      selectedProject={project}
      isMobile
      onFileOpen={openFile}
      onProjectSelect={onProjectSwitch}
      onProjectsRefresh={() => void paletteOps.refreshProjects()}
    />
  );
}

/** Memoized: a session delta re-renders the sidebar every second or so during a run, which is no news to a file tree. */
export default memo(SidebarWorkspacePane);

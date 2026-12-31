import { useEffect, useMemo, useState } from 'react';
import type { ComponentProps } from 'react';
import { User } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { api } from '@/shared/api';
import type { GitRepositorySummary, Project } from '@/shared/types';
import GitPanel from '@/modules/git-panel/GitPanel';

type GitRepositoriesProps = Omit<ComponentProps<typeof GitPanel>, 'selectedProject'> & {
  selectedProject: Project;
};

const storageKey = (projectId: string) => `git-repository:${projectId}`;

/**
 * Exported through the git-panel barrel; the sidebar and, on mobile, the
 * project-workspace module render it. Finds the repositories in a project and
 * shows the panel for one of them, so a folder of repositories works as well as
 * a project that is a repository itself.
 */
export default function GitRepositories({ selectedProject, onFileOpen, ...panelProps }: GitRepositoriesProps) {
  const { t } = useTranslation();
  const { projectId } = selectedProject;
  // Null until the first answer, so the panel does not offer "git init" for a moment in a folder of repositories.
  const [repositories, setRepositories] = useState<GitRepositorySummary[] | null>(null);
  // Remembered per project, so the panel comes back to the repository one works in.
  const [chosenPath, setChosenPath] = useState(() => localStorage.getItem(storageKey(projectId)));

  useEffect(() => {
    let isCurrent = true;
    const load = async () => {
      try {
        const response = await api.git.repositories(projectId);
        const data = await response.json() as { repositories?: GitRepositorySummary[] };
        if (isCurrent) setRepositories(data.repositories ?? []);
      } catch (error) {
        console.error('Error finding repositories:', error);
        // The panel itself still works on the project folder and reports what is wrong.
        if (isCurrent) setRepositories([]);
      }
    };
    void load();
    return () => { isCurrent = false; };
  }, [projectId]);

  const repository = repositories?.find(({ path }) => path === chosenPath) ?? repositories?.[0];
  const repositoryPath = repository?.path ?? '';

  // The panel knows projects only: a nested repository is one with a longer id, which the server resolves.
  const repositoryProject = useMemo(() => (repositoryPath ? {
    ...selectedProject,
    projectId: `${selectedProject.projectId}/${repositoryPath}`,
    fullPath: `${selectedProject.fullPath}/${repositoryPath}`,
  } : selectedProject), [repositoryPath, selectedProject]);

  if (!repositories) {
    return <p className="px-3 py-2 text-xs text-muted-foreground">{t('git:repositories.loading', { defaultValue: 'Finding repositories...' })}</p>;
  }

  const identity = repository && [repository.userName, repository.userEmail && `<${repository.userEmail}>`].filter(Boolean).join(' ');

  return (
    <div className="flex h-full flex-col">
      {repository && (
        <div className="space-y-1 px-2 py-1.5 text-xs">
          {repositories.length > 1 && (
            <select
              aria-label={t('git:repositories.label', { defaultValue: 'Repository' })}
              value={repositoryPath}
              onChange={(event) => {
                setChosenPath(event.target.value);
                localStorage.setItem(storageKey(projectId), event.target.value);
              }}
              className="h-7 w-full rounded-md border border-border bg-background px-1.5 text-foreground"
            >
              {repositories.map(({ path, branch }) => (
                <option key={path} value={path}>{path || selectedProject.displayName}{branch ? ` (${branch})` : ''}</option>
              ))}
            </select>
          )}
          <p
            title={t('git:repositories.identity', { defaultValue: 'Commits are made as' })}
            className="flex min-w-0 items-center gap-1.5 px-1 text-muted-foreground"
          >
            <User className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {repositories.length === 1 && repositoryPath ? `${repositoryPath} · ` : ''}
              {identity || t('git:repositories.noIdentity', { defaultValue: 'No commit identity set' })}
            </span>
          </p>
        </div>
      )}
      <div className="min-h-0 flex-1">
        <GitPanel
          key={repositoryProject.projectId}
          {...panelProps}
          selectedProject={repositoryProject}
          // The panel's paths start at the repository, the editor's at the project.
          onFileOpen={onFileOpen && ((filePath, diffInfo) => onFileOpen(repositoryPath ? `${repositoryPath}/${filePath}` : filePath, diffInfo))}
        />
      </div>
    </div>
  );
}

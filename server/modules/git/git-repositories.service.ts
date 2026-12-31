import { realpathSync } from 'node:fs';
import { access, readdir } from 'node:fs/promises';
import path from 'node:path';

import spawn from 'cross-spawn';

import type { GitRepositorySummary } from '@/shared/types.js';
import { AppError } from '@/shared/utils.js';

/** How far below the project a repository is still found. */
const MAX_DEPTH = 3;
/** Every repository costs a few git processes, so a folder of checkouts is cut off here. */
const MAX_REPOSITORIES = 30;
/** Generated or vendored folders: large, and a repository inside is not one to work in. Hidden folders are skipped as well. */
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'bower_components', 'vendor', 'dist', 'build', 'out', 'target', 'venv', '__pycache__']);

/**
 * Turns the `project` value of a Git request into the directory to run git in.
 *
 * The value is a project id, or `<project id>/<path>` for a repository in a
 * subfolder of the project. Every Git and Worktrees endpoint resolves it here,
 * so none of them can be pointed outside the project. Returns null for an
 * unknown project and throws for a path that is missing or leads outside.
 */
export function resolveRepositoryPath(
  reference: string,
  getProjectPathById: (projectId: string) => string | null,
): string | null {
  const separatorIndex = reference.indexOf('/');
  if (separatorIndex === -1) return getProjectPathById(reference);

  const projectPath = getProjectPathById(reference.slice(0, separatorIndex));
  if (!projectPath) return null;

  try {
    // Real paths, so a symlink cannot lead out either.
    const root = realpathSync(projectPath);
    const repositoryPath = realpathSync(path.resolve(root, reference.slice(separatorIndex + 1)));
    const relativePath = path.relative(root, repositoryPath);
    if (relativePath !== '..' && !relativePath.startsWith(`..${path.sep}`) && !path.isAbsolute(relativePath)) {
      return repositoryPath;
    }
  } catch {
    // Missing: refused below, like a path outside the project.
  }
  throw new AppError('The repository is not a folder of this project', {
    code: 'INVALID_REPOSITORY_PATH',
    statusCode: 400,
  });
}

/** Runs git and answers null when it fails, which here always means "not set" or "not a repository". */
function readGit(cwd: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn('git', args, { cwd, shell: false, stdio: ['ignore', 'pipe', 'ignore'] });
    let stdout = '';
    child.stdout?.on('data', (data: Buffer) => { stdout += data.toString(); });
    child.on('error', () => resolve(null));
    child.on('close', (code) => resolve(code === 0 ? stdout.trim() || null : null));
  });
}

async function describeRepository(projectPath: string, relativePath: string): Promise<GitRepositorySummary> {
  const cwd = path.join(projectPath, relativePath);
  // Read in the repository itself, so conditional includes in the user's Git config apply.
  const [branch, userName, userEmail] = await Promise.all([
    readGit(cwd, ['symbolic-ref', '--short', 'HEAD']),
    readGit(cwd, ['config', 'user.name']),
    readGit(cwd, ['config', 'user.email']),
  ]);
  return {
    path: relativePath,
    // A detached HEAD has no branch, only a commit.
    branch: branch ?? await readGit(cwd, ['rev-parse', '--short', 'HEAD']),
    userName,
    userEmail,
  };
}

/** Lists the repositories of a project for the source-control panel: the project's own first (path ''), then those in its subfolders. */
export async function listRepositories(projectPath: string): Promise<GitRepositorySummary[]> {
  const relativePaths: string[] = [];
  if (await readGit(projectPath, ['rev-parse', '--is-inside-work-tree']) === 'true') relativePaths.push('');

  // Level by level, so the limit drops the deepest repositories first.
  let level = [''];
  for (let depth = 1; depth <= MAX_DEPTH && level.length > 0; depth += 1) {
    const nextLevel: string[] = [];
    for (const parent of level) {
      const entries = await readdir(path.join(projectPath, parent), { withFileTypes: true }).catch(() => []);
      for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (!entry.isDirectory() || entry.name.startsWith('.') || SKIPPED_DIRECTORIES.has(entry.name)) continue;
        // Forward slashes on every platform: the client sends this back in a request.
        const relativePath = path.posix.join(parent, entry.name);
        const isRepository = await access(path.join(projectPath, relativePath, '.git')).then(() => true, () => false);
        (isRepository ? relativePaths : nextLevel).push(relativePath);
      }
    }
    level = nextLevel;
  }

  const repositories: GitRepositorySummary[] = [];
  for (const relativePath of relativePaths.slice(0, MAX_REPOSITORIES)) {
    repositories.push(await describeRepository(projectPath, relativePath));
  }
  return repositories;
}

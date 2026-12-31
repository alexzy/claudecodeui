// createGitModule: used by the server entrypoint to assemble Git routes with provider runtimes.
export { createGitModule } from './git.module.js';
// resolveRepositoryPath: used by the Worktrees module so both accept the same `project` values.
export { resolveRepositoryPath } from './git-repositories.service.js';

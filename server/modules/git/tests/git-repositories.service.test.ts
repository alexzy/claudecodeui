import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { listRepositories, resolveRepositoryPath } from '@/modules/git/git-repositories.service.js';

function withFolder(run: (root: string) => void | Promise<void>) {
  return async () => {
    const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'git-repositories-')));
    try {
      await run(root);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };
}

function initRepository(directory: string, name?: string): void {
  mkdirSync(directory, { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main', directory]);
  if (name) {
    execFileSync('git', ['config', 'user.name', name], { cwd: directory });
    execFileSync('git', ['config', 'user.email', `${name}@example.com`], { cwd: directory });
  }
}

test('lists nested repositories with their branch and identity, three levels deep', withFolder(async (root) => {
  initRepository(path.join(root, 'game'), 'alice');
  initRepository(path.join(root, 'a/b/deep'), 'bob');
  initRepository(path.join(root, 'a/b/c/too-deep'));
  initRepository(path.join(root, 'node_modules/package'));
  initRepository(path.join(root, '.hidden'));
  // Part of a repository already listed.
  initRepository(path.join(root, 'game/submodule'));

  assert.deepEqual(await listRepositories(root), [
    { path: 'game', branch: 'main', userName: 'alice', userEmail: 'alice@example.com' },
    { path: 'a/b/deep', branch: 'main', userName: 'bob', userEmail: 'bob@example.com' },
  ]);
}));

test('puts the project itself first when it is a repository', withFolder(async (root) => {
  initRepository(root, 'alice');
  initRepository(path.join(root, 'game'), 'bob');
  assert.deepEqual((await listRepositories(root)).map((repository) => [repository.path, repository.userName]), [
    ['', 'alice'],
    ['game', 'bob'],
  ]);
}));

test('resolves a project and the folders in it, and nothing outside', withFolder((root) => {
  const project = path.join(root, 'project');
  mkdirSync(path.join(project, 'game'), { recursive: true });
  mkdirSync(path.join(root, 'project-two'));
  symlinkSync(path.join(root, 'project-two'), path.join(project, 'link'));
  const resolve = (reference: string) => resolveRepositoryPath(reference, (id) => (id === 'p1' ? project : null));

  assert.equal(resolve('p1'), project);
  assert.equal(resolve('p1/game'), path.join(project, 'game'));
  assert.equal(resolve('unknown'), null);
  assert.equal(resolve('unknown/game'), null);
  for (const reference of ['p1/..', 'p1/../project-two', 'p1/link', 'p1/missing', `p1/${root}`]) {
    assert.throws(() => resolve(reference), { code: 'INVALID_REPOSITORY_PATH' }, reference);
  }
}));

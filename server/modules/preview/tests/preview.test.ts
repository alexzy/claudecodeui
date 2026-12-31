import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import express from 'express';

import { createPreviewContentRouter } from '@/modules/preview/preview.routes.js';
import { createPreviewService } from '@/modules/preview/preview.service.js';

/** The repository's contract, kept in memory; its SQL has a test of its own. */
function createMemoryLinks() {
  const rows: { id: string; userId: number; rootPath: string }[] = [];
  return {
    get: (id: string) => rows.find((row) => row.id === id) ?? null,
    findOrCreate(userId: number, rootPath: string, id: string) {
      const existing = rows.find((row) => row.userId === userId && row.rootPath === rootPath);
      if (!existing) rows.push({ id, userId, rootPath });
      return existing?.id ?? id;
    },
    delete(userId: number, id: string) {
      const index = rows.findIndex((row) => row.userId === userId && row.id === id);
      if (index !== -1) rows.splice(index, 1);
      return index !== -1;
    },
  };
}

async function withProject(run: (project: string, service: ReturnType<typeof createPreviewService>) => Promise<void>) {
  const base = await mkdtemp(path.join(os.tmpdir(), 'preview-'));
  const project = path.join(base, 'project');
  await mkdir(path.join(project, 'docs/art/img'), { recursive: true });
  await mkdir(path.join(project, 'shared'), { recursive: true });
  await writeFile(path.join(base, 'outside.html'), 'outside');
  await writeFile(path.join(project, 'secret.html'), 'above the root');
  await writeFile(path.join(project, 'docs/art/page.html'), '<img src="img/a.png"><script src="./a.js"></script>');
  await writeFile(path.join(project, 'docs/art/up.html'), '<link href="../../shared/a.css">');
  await writeFile(path.join(project, 'docs/art/a.js'), '1');
  await writeFile(path.join(project, 'docs/art/server.py'), 'secret');
  await writeFile(path.join(project, 'docs/art/.env'), 'secret');
  await writeFile(path.join(project, 'docs/art/img/a.png'), 'png');
  await writeFile(path.join(project, 'shared/a.css'), 'a{}');
  await symlink(path.join(base, 'outside.html'), path.join(project, 'docs/art/link.html'));
  await symlink(path.join(project, 'docs/art/.env'), path.join(project, 'docs/art/env.txt'));
  try {
    await run(project, createPreviewService({ links: createMemoryLinks(), canAccessPath: () => true, getProjectPathById: (id) => (id === 'p' ? project : null) }));
  } finally {
    await rm(base, { recursive: true, force: true });
  }
}

test('a link opens the page directory and nothing else', () => withProject(async (project, service) => {
  const link = await service.create(1, 'p', 'docs/art/page.html');
  assert.equal(link.rootPath, path.join(project, 'docs/art'));
  assert.equal((await service.create(1, 'p', path.join(project, 'docs/art/page.html'))).id, link.id);
  assert.ok(await service.resolve(link.id, 'img/a.png'));
  for (const denied of ['../../secret.html', '.env', 'env.txt', 'server.py', 'link.html', 'img', '', 'missing.png']) {
    assert.equal(await service.resolve(link.id, denied), null, denied);
  }
  assert.equal(await service.resolve('unknown', 'page.html'), null);
}));

test('a revoked link stops working, and only its owner can revoke it', () => withProject(async (_project, service) => {
  const { id } = await service.create(1, 'p', 'docs/art/page.html');
  assert.throws(() => service.revoke(2, id), { code: 'PREVIEW_LINK_NOT_FOUND' });
  assert.ok(await service.resolve(id, 'page.html'));
  service.revoke(1, id);
  assert.equal(await service.resolve(id, 'page.html'), null);
  assert.notEqual((await service.create(1, 'p', 'docs/art/page.html')).id, id);
}));

test('the root rises only as far as the page refers, never above the project', () => withProject(async (project, service) => {
  const link = await service.create(1, 'p', 'docs/art/up.html');
  assert.equal(link.rootPath, project);
  assert.match(link.url, /\/docs\/art\/up\.html$/);
  assert.ok(await service.resolve(link.id, 'shared/a.css'));
}));

test('only HTML inside a known project can be linked', () => withProject(async (_project, service) => {
  await assert.rejects(service.create(1, 'p', '../outside.html'), { code: 'PREVIEW_FILE_NOT_FOUND' });
  await assert.rejects(service.create(1, 'p', 'docs/art/link.html'), { code: 'PREVIEW_FILE_NOT_FOUND' });
  await assert.rejects(service.create(1, 'p', 'docs/art/server.py'), { code: 'PREVIEW_NOT_HTML' });
  await assert.rejects(service.create(1, 'other', 'docs/art/page.html'), { code: 'PROJECT_NOT_FOUND' });
}));

test('every response is sandboxed and encoded traversal is refused', () => withProject(async (_project, service) => {
  const app = express();
  app.use('/preview', createPreviewContentRouter(service));
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const { id, url } = await service.create(1, 'p', 'docs/art/page.html');
    const page = await fetch(origin + url);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy') ?? '', /^sandbox (?!.*allow-same-origin)/);
    const denied = await fetch(`${origin}/preview/${id}/..%2f..%2fsecret.html`);
    assert.equal(denied.status, 404);
  } finally {
    server.close();
  }
}));

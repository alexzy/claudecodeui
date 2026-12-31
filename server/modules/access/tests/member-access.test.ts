import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

import express from 'express';

import { enforceAccountAccess, getAccountAccess, restrictRunOptions } from '@/modules/access/index.js';
import { closeConnection, initializeDatabase, projectsDb, sessionsDb, userDb, userProjectAccessDb } from '@/modules/database/index.js';
import { getModuleDirectory } from '@/shared/utils.js';

const base = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'member-access-')));
const granted = path.join(base, 'granted');
const lookalike = path.join(base, 'granted-not');
const secret = path.join(base, 'secret');
const previousDatabasePath = process.env.DATABASE_PATH;

let admin = 0;
let member = 0;
let ids: Record<'granted' | 'nested' | 'lookalike' | 'secret', string>;
let server: ReturnType<express.Express['listen']>;

before(async () => {
  for (const folder of [path.join(granted, 'nested'), lookalike, secret]) mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(secret, 'key.txt'), 'x');
  symlinkSync(secret, path.join(granted, 'out'));
  symlinkSync(path.join(secret, 'later.txt'), path.join(granted, 'dangling'));

  closeConnection();
  process.env.DATABASE_PATH = path.join(base, 'auth.db');
  await initializeDatabase();
  admin = Number(userDb.createUser('admin', 'hash', 'admin').id);
  member = Number(userDb.createUser('member', 'hash').id);
  const add = (folder: string) => {
    projectsDb.createProjectPath(folder);
    return projectsDb.getProjectPath(folder)!.project_id;
  };
  ids = { granted: add(granted), nested: add(path.join(granted, 'nested')), lookalike: add(lookalike), secret: add(secret) };
  sessionsDb.createAppSession('s-granted', 'claude', granted, 'granted');
  sessionsDb.createAppSession('s-secret', 'claude', secret, 'secret');
  userProjectAccessDb.replacePaths(member, [granted]);

  const app = express();
  // Stands in for the login check, then reports whether a feature's routes would have seen the request.
  app.use('/api/:feature', (request, _response, next) => {
    (request as typeof request & { user: unknown }).user = { id: Number(request.headers['x-user']) };
    next();
  }, express.json(), enforceAccountAccess, (request, response) => {
    response.json({ reached: true, url: request.url, body: request.body });
  });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
});

after(() => {
  server.close();
  closeConnection();
  if (previousDatabasePath === undefined) delete process.env.DATABASE_PATH;
  else process.env.DATABASE_PATH = previousDatabasePath;
  rmSync(base, { recursive: true, force: true });
});

async function ask(method: string, url: string, body?: unknown, user = member) {
  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${url}`, {
    method,
    headers: { 'x-user': String(user), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() as { url?: string; body?: Record<string, unknown> } };
}

const status = async (...request: Parameters<typeof ask>) => (await ask(...request)).status;

test('a folder grant covers its subfolders and nothing beside or behind it', () => {
  const access = getAccountAccess(member);
  assert.equal(access.canAccessPath(granted), true);
  assert.equal(access.canAccessPath(path.join(granted, 'nested/new/file.txt')), true);
  for (const refused of [lookalike, secret, base, path.join(granted, '../secret'), path.join(granted, 'out/key.txt'),
    path.join(granted, 'out/new.txt'), path.join(granted, 'dangling'), 'granted', '', null, undefined]) {
    assert.equal(access.canAccessPath(refused), false, String(refused));
  }
  assert.equal(access.canAccessProject(ids.nested), true);
  assert.equal(access.canAccessProject(`${ids.secret}/sub`), false);
  assert.equal(access.canAccessSession('s-granted'), true);
  assert.equal(access.canAccessSession('s-secret'), false);
  assert.equal(access.canAccessSession('unknown'), false);
});

test('an unknown, signed-out or disabled account may do nothing', () => {
  const disabled = Number(userDb.createUser('disabled', 'hash', 'admin').id);
  assert.equal(getAccountAccess(disabled).isAdmin, true);
  userDb.setActive(disabled, false);
  for (const id of [disabled, 9999, null, undefined, 'x', '']) {
    const access = getAccountAccess(id);
    assert.deepEqual([access.isAdmin, access.allowShell, access.allowBypass, access.canAccessPath(granted), access.canAccessSession('s-granted')],
      [false, false, false, false, false], String(id));
  }
});

test('requests naming another project or session are refused', async () => {
  const file = encodeURIComponent(path.join(secret, 'key.txt'));
  const cases: [number, string, string, unknown?][] = [
    [200, 'GET', `/api/file-tree/projects/${ids.granted}/files`],
    [403, 'GET', `/api/file-tree/projects/${ids.secret}/files`],
    [200, 'GET', `/api/file-tree/projects/${ids.granted}/file?filePath=nested/a.txt`],
    [403, 'GET', `/api/file-tree/projects/${ids.granted}/file?filePath=${file}`],
    [403, 'GET', `/api/file-tree/projects/${ids.granted}/file?filePath=out/key.txt`],
    [403, 'GET', `/api/file-tree/projects/${ids.granted}/files/content?path=../secret/key.txt`],
    [403, 'GET', `/api/file-tree/projects/${ids.granted}/files/content?path=a&path=${file}`],
    [403, 'PUT', `/api/file-tree/projects/${ids.granted}/file`, { filePath: 'dangling', content: 'x' }],
    [200, 'PUT', `/api/file-tree/projects/${ids.granted}/file`, { filePath: 'a.txt', content: 'x' }],
    [200, 'GET', `/api/git/status?project=${ids.granted}`],
    [200, 'GET', `/api/git/status?project=${ids.granted}/nested`],
    [403, 'GET', `/api/git/status?project=${ids.lookalike}`],
    [403, 'GET', '/api/git/status'],
    [403, 'POST', `/api/git/commit?project=${ids.granted}`, { project: ids.secret }],
    [200, 'GET', '/api/providers/sessions/s-granted/messages'],
    [403, 'GET', '/api/providers/sessions/s-secret/messages'],
    [403, 'GET', '/API/Providers/Sessions/s-secret/messages/'],
    [403, 'DELETE', '/api/providers/sessions/s-secret'],
    [403, 'DELETE', '/api/providers/sessions/recent'],
    [200, 'POST', '/api/providers/sessions', { projectPath: granted }],
    [403, 'POST', '/api/providers/sessions', { projectPath: secret }],
    [403, 'POST', '/api/providers/sessions', {}],
    [403, 'GET', `/api/providers/claude/skills?workspacePath=${encodeURIComponent(secret)}`],
    [403, 'POST', '/api/scheduled-messages', { sessionId: 's-secret' }],
    [200, 'POST', '/api/scheduled-messages', { sessionId: 's-granted' }],
    [403, 'POST', '/api/previews', { projectId: ids.secret }],
    [403, 'POST', '/api/commands/execute', { context: { projectPath: secret } }],
    [403, 'GET', `/api/taskmaster/tasks/${ids.secret}`],
    [200, 'GET', `/api/taskmaster/tasks/${ids.granted}`],
  ];
  for (const [expected, method, url, body] of cases) {
    assert.equal(await status(method, url, body), expected, `${method} ${url}`);
    assert.equal(await status(method, url, body, admin), 200, `admin ${method} ${url}`);
  }
});

test('an allowed request reaches its routes with the mount prefix still removed', async () => {
  assert.equal((await ask('GET', `/api/git/status?project=${ids.granted}`)).body.url, `/status?project=${ids.granted}`);
});

test('the bypass modes need the bypass', async () => {
  const url = '/api/providers/claude/sessions/s-granted/active-permission-mode';
  const mode = { permissionMode: 'bypassPermissions' };
  const created = async () => (await ask('POST', '/api/providers/sessions', { projectPath: granted, ...mode })).body.body?.permissionMode;
  assert.equal(await status('POST', url, mode), 403);
  assert.equal(await status('POST', url, { permissionMode: 'plan' }), 200);
  assert.equal(await created(), 'default');

  const unattended = { cwd: secret, permissionMode: 'auto', model: 'm', toolsSettings: { allowedTools: ['Read'], skipPermissions: true } };
  assert.deepEqual(restrictRunOptions(getAccountAccess(member), unattended), {
    model: 'm',
    permissionMode: 'default',
    enforcePermissionMode: true,
    toolsSettings: { allowedTools: [], disallowedTools: [], skipPermissions: false },
  });
  assert.equal(restrictRunOptions(getAccountAccess(admin), unattended), unattended);

  userDb.updateAccountSettings(member, { role: 'member', allowShell: false, allowBypass: true });
  assert.equal(await status('POST', url, mode), 200);
  assert.equal(await created(), 'bypassPermissions');
  const restricted = restrictRunOptions(getAccountAccess(member), unattended);
  assert.equal(restricted.permissionMode, 'auto');
  assert.deepEqual(restricted.toolsSettings.allowedTools, ['Read']);
  assert.equal(restricted.cwd, undefined);
  userDb.updateAccountSettings(member, { role: 'member', allowShell: false, allowBypass: false });
});

/** Every route the server's source registers under `/api`, as `METHOD /path`. */
function listRegisteredRoutes(): string[] {
  const serverRoot = path.resolve(getModuleDirectory(import.meta.url), '../../..');
  const read = (file: string) => readFileSync(path.join(serverRoot, file), 'utf8');
  const entrypoint = read('index.ts');
  const sources: Record<string, string[]> = {
    'file-tree': ['file-tree/file-tree.routes.ts'],
    projects: ['projects/projects.routes.ts', 'projects/project-clone.routes.ts'],
    assets: ['assets/assets.routes.ts'],
    git: ['git/git.routes.ts'],
    worktrees: ['worktrees/worktrees.routes.ts'],
    taskmaster: ['taskmaster/taskmaster.routes.ts'],
    commands: ['commands/commands.routes.ts'],
    settings: ['settings/settings.routes.ts'],
    system: ['system/system.routes.ts'],
    notifications: ['notifications/notifications.routes.ts'],
    user: ['user/user.routes.ts'],
    plugins: ['plugins/plugins.routes.ts'],
    'browser-use': ['browser-use/browser-use.routes.ts'],
    providers: ['providers/provider.routes.ts'],
    'scheduled-messages': ['scheduled-messages/scheduled-messages.routes.ts'],
    voice: ['voice/voice.routes.ts'],
    previews: ['preview/preview.routes.ts'],
    'admin/users': ['access/accounts.routes.ts'],
  };

  // A mount this list does not know, or one without the account check, fails here.
  const mounts = [...entrypoint.matchAll(/app\.use\('\/api\/([^']+)', (.*)\);/g)].map(([, name, handlers]) => ({ name, handlers }));
  const ownCredentials = ['auth', 'browser-use-mcp', 'agent'];
  assert.deepEqual(mounts.map((mount) => mount.name).filter((name) => !ownCredentials.includes(name)).sort(), Object.keys(sources).sort());
  for (const mount of mounts) {
    assert.equal(mount.handlers.startsWith('...signedIn, '), !ownCredentials.includes(mount.name), mount.name);
  }

  return Object.entries(sources).flatMap(([mount, files]) => files.flatMap((file) =>
    [...read(`modules/${file}`).matchAll(/^\s*router\.(get|post|put|patch|delete|all)\(\s*['"]([^'"]+)['"]/gm)]
      .map(([, method, route]) => `${method === 'all' ? 'POST' : method.toUpperCase()} /api/${mount}${route === '/' ? '' : route}`)));
}

test('of all registered routes, a member without any project reaches only these', async () => {
  const outsider = Number(userDb.createUser('outsider', 'hash').id);
  const routes = listRegisteredRoutes();
  assert.ok(routes.length > 150, `found only ${routes.length} routes`);

  const reached: string[] = [];
  for (const route of routes) {
    const [method, pattern] = route.split(' ');
    const url = pattern.replace(':provider', 'claude').replace(':projectId', ids.granted).replace(':sessionId', 's-granted')
      .replace(/:\w+/g, 'x').replace('*', 'x');
    if (await status(method, url, method === 'GET' ? undefined : {}, outsider) === 200) reached.push(route);
  }

  // Before adding a line, make sure the handler shows and changes nothing of a project.
  assert.deepEqual(reached.filter((route) => !/^\w+ \/api\/(user|notifications|assets|voice)\//.test(route)).sort(), [
    'DELETE /api/previews/:id',
    'DELETE /api/scheduled-messages/:id',
    'GET /api/file-tree/upload-limits',
    'GET /api/projects',
    'GET /api/projects/archived',
    'GET /api/providers/:provider/auth/status',
    'GET /api/providers/:provider/capabilities',
    'GET /api/providers/:provider/cli',
    'GET /api/providers/:provider/models',
    'GET /api/providers/:provider/project-selection',
    'GET /api/providers/:provider/skills',
    'GET /api/providers/capabilities',
    'GET /api/providers/search/sessions',
    'GET /api/providers/sessions/archived',
    'GET /api/providers/sessions/pinned',
    'GET /api/providers/sessions/recent',
    'GET /api/providers/sessions/running',
    'GET /api/scheduled-messages',
    'GET /api/settings/notification-preferences',
    'GET /api/settings/push/vapid-public-key',
    'GET /api/system/keep-awake',
    'GET /api/system/source',
    'GET /api/taskmaster/installation-status',
    'GET /api/taskmaster/prd-templates',
    'POST /api/commands/execute',
    'POST /api/commands/list',
    'POST /api/settings/push/subscribe',
    'POST /api/settings/push/unsubscribe',
    'PUT /api/settings/notification-preferences',
  ]);
});

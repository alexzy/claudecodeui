import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

import Database from 'better-sqlite3';

import { createAccountsService } from '@/modules/access/accounts.service.js';
import { apiKeysDb, closeConnection, initializeDatabase, userDb, userProjectAccessDb } from '@/modules/database/index.js';

const base = mkdtempSync(path.join(os.tmpdir(), 'accounts-'));
const previousDatabasePath = process.env.DATABASE_PATH;
const announced: number[] = [];
const service = createAccountsService({
  users: userDb,
  projectAccess: userProjectAccessDb,
  isKnownProject: (projectPath) => projectPath.startsWith('/work/'),
  hashPassword: async (password) => `hashed:${password}`,
  announceChange: (userId) => announced.push(userId),
});

before(async () => {
  closeConnection();
  process.env.DATABASE_PATH = path.join(base, 'auth.db');
  // The table as it was before accounts had roles.
  const old = new Database(process.env.DATABASE_PATH);
  old.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP, last_login DATETIME, is_active BOOLEAN DEFAULT 1);
    INSERT INTO users (username, password_hash) VALUES ('owner', 'hash');`);
  old.close();
  await initializeDatabase();
  await initializeDatabase();
});

after(() => {
  closeConnection();
  if (previousDatabasePath === undefined) delete process.env.DATABASE_PATH;
  else process.env.DATABASE_PATH = previousDatabasePath;
  rmSync(base, { recursive: true, force: true });
});

test('an account from before roles existed becomes an administrator, a new one a member', async () => {
  assert.equal(userDb.getUserById(1)?.role, 'admin');
  const account = await service.create({ username: 'colleague', password: 'secret1', projectPaths: ['/work/a'] });
  assert.deepEqual([account.role, account.allowShell, account.allowBypass, account.projectPaths], ['member', false, false, ['/work/a']]);
  assert.equal(userDb.hasCompletedOnboarding(account.id), true);
  assert.equal(userDb.getPasswordHash(account.id), 'hashed:secret1');
});

test('invalid input is refused before anything is written', async () => {
  const before = service.list();
  for (const [input, code] of [
    [{ username: 'ab', password: 'secret1' }, 'ACCOUNT_USERNAME_TOO_SHORT'],
    [{ username: 'other', password: 'short' }, 'ACCOUNT_PASSWORD_TOO_SHORT'],
    [{ username: 'Colleague', password: 'secret1' }, 'ACCOUNT_USERNAME_TAKEN'],
    [{ username: 'other', password: 'secret1', role: 'root' }, 'INVALID_ACCOUNT'],
    [{ username: 'other', password: 'secret1', allowShell: 1 }, 'INVALID_ACCOUNT'],
    [{ username: 'other', password: 'secret1', projectPaths: ['/etc'] }, 'ACCOUNT_PROJECT_UNKNOWN'],
  ] as const) {
    await assert.rejects(service.create(input), { code });
  }
  assert.throws(() => service.update(2, { allowShell: true, projectPaths: ['/etc'] }), { code: 'ACCOUNT_PROJECT_UNKNOWN' });
  assert.deepEqual(service.list(), before);
});

test('the last active administrator stays one', () => {
  for (const change of [{ role: 'member' }, { isActive: false }]) {
    assert.throws(() => service.update(1, change), { code: 'LAST_ADMIN' });
  }
  service.update(2, { role: 'admin' });
  assert.equal(service.update(1, { role: 'member' }).role, 'member');
  service.update(1, { role: 'admin' });
  service.update(2, { role: 'member' });
});

test('a change is announced, and a new password or disabling ends earlier logins', async () => {
  const version = () => service.list() && userDb.listAccounts().find((account) => account.id === 2)!.token_version;
  announced.length = 0;
  const start = version();
  service.update(2, { allowShell: true });
  assert.equal(version(), start);
  await service.resetPassword(2, 'another1');
  assert.equal(version(), start + 1);
  service.update(2, { isActive: false });
  assert.equal(version(), start + 2);
  service.update(2, { isActive: true });
  assert.equal(version(), start + 2);
  assert.deepEqual(announced, [2, 2, 2, 2]);
});

test('an API key works only for an administrator', () => {
  const { apiKey } = apiKeysDb.createApiKey(2, 'key');
  assert.equal(apiKeysDb.validateApiKey(apiKey), undefined);
  service.update(2, { role: 'admin' });
  assert.equal(apiKeysDb.validateApiKey(apiKey)?.id, 2);
  service.update(2, { role: 'member' });
});

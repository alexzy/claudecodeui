import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { closeConnection } from '@/modules/database/connection.js';
import { initializeDatabase } from '@/modules/database/init-db.js';
import { previewLinksDb } from '@/modules/database/repositories/preview-links.db.js';
import { userDb } from '@/modules/database/repositories/users.js';

test('links survive a restart, stay the same per user and folder, and end when revoked', async () => {
  const previous = process.env.DATABASE_PATH;
  const directory = await mkdtemp(path.join(tmpdir(), 'preview-links-'));
  closeConnection();
  process.env.DATABASE_PATH = path.join(directory, 'auth.db');
  try {
    await initializeDatabase();
    const owner = Number(userDb.createUser('link-owner', 'unused-test-hash').id);
    const other = Number(userDb.createUser('other-user', 'unused-test-hash').id);
    assert.equal(previewLinksDb.findOrCreate(owner, '/work/art', 'first'), 'first');
    closeConnection();
    await initializeDatabase();
    assert.equal(previewLinksDb.getRootPath('first'), '/work/art');
    assert.equal(previewLinksDb.findOrCreate(owner, '/work/art', 'second'), 'first');
    assert.equal(previewLinksDb.findOrCreate(other, '/work/art', 'third'), 'third');

    assert.equal(previewLinksDb.delete(other, 'first'), false);
    assert.equal(previewLinksDb.delete(owner, 'first'), true);
    assert.equal(previewLinksDb.getRootPath('first'), null);
    assert.equal(previewLinksDb.getRootPath('third'), '/work/art');
  } finally {
    closeConnection();
    if (previous === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

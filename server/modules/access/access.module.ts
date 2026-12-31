import { createRequire } from 'node:module';

import type { RequestHandler } from 'express';

import { announceAccountAccessChanged, getAccountAccess } from '@/modules/access/account-access.service.js';
import { createAccountsRouter } from '@/modules/access/accounts.routes.js';
import { createAccountsService } from '@/modules/access/accounts.service.js';
import { projectsDb, userDb, userProjectAccessDb } from '@/modules/database/index.js';
import { AppError } from '@/shared/utils.js';

// bcrypt ships no TypeScript declarations here, so its CommonJS surface is narrowed once.
const bcrypt = createRequire(import.meta.url)('bcrypt') as { hash(password: string, rounds: number): Promise<string> };

const requireAdmin: RequestHandler = (request, _response, next) => {
  const userId = (request as typeof request & { user?: { id?: number } }).user?.id;
  next(getAccountAccess(userId).isAdmin
    ? undefined
    : new AppError('Only an administrator can manage accounts.', { code: 'ACCESS_DENIED', statusCode: 403 }));
};

/** Used by the server entrypoint for `/api/admin/users`. */
export const accountsRoutes = createAccountsRouter(createAccountsService({
  users: userDb,
  projectAccess: userProjectAccessDb,
  isKnownProject: (projectPath) => projectsDb.getProjectPath(projectPath) !== null,
  hashPassword: (password) => bcrypt.hash(password, 12),
  announceChange: announceAccountAccessChanged,
}), requireAdmin);

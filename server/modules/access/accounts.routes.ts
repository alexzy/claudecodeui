import express from 'express';

import type { createAccountsService } from '@/modules/access/accounts.service.js';
import { AppError, asyncHandler, createApiSuccessResponse } from '@/shared/utils.js';

function readAccountId(value: unknown): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Account not found.', { code: 'ACCOUNT_NOT_FOUND', statusCode: 404 });
  }
  return id;
}

/** Used by this module's composition root; `requireAdmin` guards every route on its own as well. */
export function createAccountsRouter(
  service: ReturnType<typeof createAccountsService>,
  requireAdmin: express.RequestHandler,
): express.Router {
  const router = express.Router();
  router.use(requireAdmin);

  router.get('/', (_req, res) => {
    res.json(createApiSuccessResponse({ accounts: service.list() }));
  });
  router.post('/', asyncHandler(async (req, res) => {
    res.status(201).json(createApiSuccessResponse({ account: await service.create(req.body ?? {}) }));
  }));
  router.patch('/:id', asyncHandler(async (req, res) => {
    res.json(createApiSuccessResponse({ account: service.update(readAccountId(req.params.id), req.body ?? {}) }));
  }));
  router.post('/:id/password', asyncHandler(async (req, res) => {
    await service.resetPassword(readAccountId(req.params.id), req.body?.password);
    res.status(204).end();
  }));
  return router;
}

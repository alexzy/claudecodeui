import express from 'express';

import type { createPreviewService } from '@/modules/preview/preview.service.js';
import { AppError, asyncHandler } from '@/shared/utils.js';

/** The signed-in user, put on the request by the authentication in front of these routes. */
function readUserId(req: express.Request): number {
  return Number((req as express.Request & { user: { id: number | string } }).user.id);
}

type PreviewService = ReturnType<typeof createPreviewService>;

/** Used by this module's composition root for the signed-in endpoint that creates and revokes preview links. */
export function createPreviewLinksRouter(service: PreviewService): express.Router {
  const router = express.Router();
  router.post('/', asyncHandler(async (req, res) => {
    const { projectId, filePath } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof projectId !== 'string' || !projectId || typeof filePath !== 'string' || !filePath) {
      throw new AppError('projectId and filePath are required', { code: 'INVALID_PREVIEW_REQUEST', statusCode: 400 });
    }
    res.json(await service.create(readUserId(req), projectId, filePath));
  }));
  router.delete('/:id', (req, res) => {
    service.revoke(readUserId(req), req.params.id);
    res.status(204).end();
  });
  return router;
}

/** Used by this module's composition root to serve previewed pages; the link id is the only credential. */
export function createPreviewContentRouter(service: PreviewService): express.Router {
  const router = express.Router();
  router.get('/:id/*', asyncHandler(async (req, res) => {
    const { id, 0: relativePath } = req.params as Record<string, string>;
    const filePath = await service.resolve(id, relativePath);

    // These pages share CloudCLI's origin. The sandbox gives them an opaque one
    // instead, so their scripts cannot read the login token or call the API.
    res.setHeader('Content-Security-Policy', 'sandbox allow-scripts allow-forms allow-modals allow-popups');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    // Revalidated every time, so a refresh always shows what is on disk.
    res.setHeader('Cache-Control', 'no-cache');

    if (!filePath) {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    // Hidden segments were judged relative to the shared root; the root itself may sit below one.
    res.sendFile(filePath, { dotfiles: 'allow', cacheControl: false });
  }));
  return router;
}

import { getAccountAccess } from '@/modules/access/index.js';
import { previewLinksDb, projectsDb } from '@/modules/database/index.js';
import { createPreviewContentRouter, createPreviewLinksRouter } from '@/modules/preview/preview.routes.js';
import { createPreviewService } from '@/modules/preview/preview.service.js';

const previewService = createPreviewService({
  getProjectPathById: (projectId) => projectsDb.getProjectPathById(projectId),
  canAccessPath: (userId, folderPath) => getAccountAccess(userId).canAccessPath(folderPath),
  links: previewLinksDb,
});

/** Used by the server entrypoint for the authenticated `/api/previews` endpoint. */
export const previewLinksRoutes = createPreviewLinksRouter(previewService);

/** Used by the server entrypoint for the public `/preview` pages. */
export const previewContentRoutes = createPreviewContentRouter(previewService);

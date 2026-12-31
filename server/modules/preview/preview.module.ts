import { previewLinksDb, projectsDb } from '@/modules/database/index.js';
import { createPreviewContentRouter, createPreviewLinksRouter } from '@/modules/preview/preview.routes.js';
import { createPreviewService } from '@/modules/preview/preview.service.js';

const previewService = createPreviewService({
  getProjectPathById: (projectId) => projectsDb.getProjectPathById(projectId),
  links: previewLinksDb,
});

/** Used by the server entrypoint for the authenticated `/api/previews` endpoint. */
export const previewLinksRoutes = createPreviewLinksRouter(previewService);

/** Used by the server entrypoint for the public `/preview` pages. */
export const previewContentRoutes = createPreviewContentRouter(previewService);

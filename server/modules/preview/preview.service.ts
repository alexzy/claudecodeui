import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

import { AppError } from '@/shared/utils.js';

type PreviewServiceDependencies = {
  getProjectPathById: (projectId: string) => string | null;
  /** Whether the account that made a link may still open its folder. */
  canAccessPath: (userId: number, folderPath: string) => boolean;
  links: {
    get(linkId: string): { rootPath: string; userId: number } | null;
    findOrCreate(userId: number, rootPath: string, newLinkId: string): string;
    delete(userId: number, linkId: string): boolean;
  };
};

type PreviewLink = {
  id: string;
  /** Path to open, relative to the CloudCLI origin. */
  url: string;
  /** The only directory the link gives access to. */
  rootPath: string;
};

/** What a page and its assets are made of. Everything else in the directory stays private to a link holder. */
const SERVED_EXTENSIONS = new Set([
  'html', 'htm', 'css', 'js', 'mjs', 'json', 'map', 'wasm', 'txt', 'xml', 'webmanifest',
  'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'bmp', 'avif', 'apng',
  'woff', 'woff2', 'ttf', 'otf', 'eot',
  'mp3', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'weba', 'mp4', 'webm', 'ogv', 'mov', 'm4v',
  'glb', 'gltf', 'atlas', 'fnt',
]);

const extensionOf = (filePath: string) => path.extname(filePath).slice(1).toLowerCase();

function previewError(message: string, statusCode: number, code: string): AppError {
  return new AppError(message, { code, statusCode });
}

function isInside(rootPath: string, candidatePath: string): boolean {
  const relative = path.relative(rootPath, candidatePath);
  return relative !== '' && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
}

/** How many directories above its own a page's `src`, `href` and `url()` references reach. */
function countParentLevels(html: string): number {
  let levels = 0;
  for (const match of html.matchAll(/(?:(?:src|href|poster)\s*=\s*["']?|url\(\s*["']?)((?:\.\/)*(?:\.\.\/)+)/gi)) {
    levels = Math.max(levels, match[1].split('../').length - 1);
  }
  return levels;
}

/**
 * Used by this module's composition root to hand out unguessable links to one
 * directory of a project and to resolve requests made through them.
 */
export function createPreviewService({ getProjectPathById, canAccessPath, links }: PreviewServiceDependencies) {
  return {
    async create(userId: number, projectId: string, filePath: string): Promise<PreviewLink> {
      const projectPath = getProjectPathById(projectId);
      if (!projectPath) {
        throw previewError('Project not found', 404, 'PROJECT_NOT_FOUND');
      }

      const projectRoot = await fs.realpath(projectPath);
      const pagePath = await fs.realpath(path.resolve(projectRoot, filePath)).catch(() => null);
      if (!pagePath || !isInside(projectRoot, pagePath)) {
        throw previewError('File not found in this project', 404, 'PREVIEW_FILE_NOT_FOUND');
      }
      if (!['html', 'htm'].includes(extensionOf(pagePath))) {
        throw previewError('Only HTML files can be previewed', 400, 'PREVIEW_NOT_HTML');
      }

      let rootPath = path.dirname(pagePath);
      for (let level = countParentLevels(await fs.readFile(pagePath, 'utf8')); level > 0; level -= 1) {
        if (rootPath === projectRoot) break;
        rootPath = path.dirname(rootPath);
      }

      const id = links.findOrCreate(userId, rootPath, randomBytes(16).toString('base64url'));
      const pageUrl = path.relative(rootPath, pagePath).split(path.sep).map(encodeURIComponent).join('/');
      return { id, url: `/preview/${id}/${pageUrl}`, rootPath };
    },

    /** Ends a link for everyone who has it; previewing the page again makes a new one. */
    revoke(userId: number, linkId: string): void {
      if (!links.delete(userId, linkId)) {
        throw previewError('Preview link not found', 404, 'PREVIEW_LINK_NOT_FOUND');
      }
    },

    /** Resolves a requested path to a real file, or null for anything a link must not reveal. */
    async resolve(id: string, relativePath: string): Promise<string | null> {
      const link = links.get(id);
      // A link never outlives its maker's own access to the folder.
      if (!link || relativePath.includes('\0') || !canAccessPath(link.userId, link.rootPath)) return null;
      const { rootPath } = link;

      const segments = relativePath.split(/[\\/]/);
      if (segments.some((segment) => segment.startsWith('.'))) return null;

      // Checked after following symlinks, so a link cannot lead out of the root
      // or present a private file under a servable name.
      const realPath = await fs.realpath(path.join(rootPath, ...segments)).catch(() => null);
      if (!realPath || !isInside(rootPath, realPath)) return null;
      if (path.relative(rootPath, realPath).split(path.sep).some((segment) => segment.startsWith('.'))) return null;
      if (!SERVED_EXTENSIONS.has(extensionOf(realPath))) return null;

      const stats = await fs.stat(realPath).catch(() => null);
      return stats?.isFile() ? realPath : null;
    },
  };
}

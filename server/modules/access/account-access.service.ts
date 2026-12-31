import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';

import { projectsDb, sessionsDb, userDb, userProjectAccessDb } from '@/modules/database/index.js';
import type { AccountAccess, AnyRecord } from '@/shared/types.js';

/**
 * Follows symlinks in the part of the path that exists, so a file about to be
 * created is judged by the folder it lands in. Null for a dangling symlink:
 * where that leads cannot be known.
 */
function resolveRealPath(targetPath: string): string | null {
  const missing: string[] = [];
  let existing = path.resolve(targetPath);
  for (;;) {
    try {
      return path.join(realpathSync(existing), ...missing);
    } catch {
      if (lstatSync(existing, { throwIfNoEntry: false })) return null;
      const parent = path.dirname(existing);
      if (parent === existing) return null;
      missing.unshift(path.basename(existing));
      existing = parent;
    }
  }
}

function isSameOrInside(folderPath: string, targetPath: string): boolean {
  const relative = path.relative(folderPath, targetPath);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/**
 * Used by every module that serves more than one account (WebSocket, Projects,
 * Providers, Preview, Scheduled Messages, TaskMaster) to learn what one may do.
 */
export function getAccountAccess(userId: string | number | null | undefined): AccountAccess {
  const numericId = userId === null || userId === undefined ? Number.NaN : Number(userId);
  const user = Number.isInteger(numericId) ? userDb.getUserById(numericId) : undefined;
  const isAdmin = user?.role === 'admin';

  let grantedPaths: string[] | null = null;
  // One listing asks about the same few project folders for hundreds of sessions.
  const answers = new Map<string, boolean>();
  const canAccessPath = (targetPath: string | null | undefined): boolean => {
    if (isAdmin) return true;
    if (!user || !targetPath || targetPath.includes('\0') || !path.isAbsolute(targetPath)) return false;
    let answer = answers.get(targetPath);
    if (answer === undefined) {
      grantedPaths ??= userProjectAccessDb.listPaths(numericId)
        .map(resolveRealPath)
        .filter((granted) => granted !== null);
      const realPath = resolveRealPath(targetPath);
      answer = realPath !== null && grantedPaths.some((granted) => isSameOrInside(granted, realPath));
      answers.set(targetPath, answer);
    }
    return answer;
  };

  return {
    isAdmin,
    allowShell: isAdmin || Boolean(user?.allow_shell),
    allowBypass: isAdmin || Boolean(user?.allow_bypass),
    canAccessPath,
    canAccessProject: (projectReference) =>
      isAdmin || canAccessPath(projectsDb.getProjectPathById(projectReference.split('/')[0])),
    canAccessSession: (sessionId) => isAdmin || canAccessPath(sessionsDb.getSessionById(sessionId)?.project_path),
  };
}

/** Modes in which a provider acts without asking. */
const UNATTENDED_PERMISSION_MODES = new Set(['bypassPermissions', 'auto']);

/** Used by this module's rules and by `restrictRunOptions` to replace a mode the account may not use. */
export function restrictPermissionMode(access: AccountAccess, permissionMode: unknown): string {
  return typeof permissionMode === 'string' && (access.allowBypass || !UNATTENDED_PERMISSION_MODES.has(permissionMode))
    ? permissionMode
    : 'default';
}

/**
 * Used by the WebSocket module on every turn it starts, interactive, queued or
 * scheduled, to keep a member's run inside what the account may do.
 *
 * Only the listed options pass. The browser can send anything, and options such
 * as `cwd` would move the run out of the session's project.
 */
export function restrictRunOptions(access: AccountAccess, options: AnyRecord): AnyRecord {
  if (access.isAdmin) return options;

  const restricted: AnyRecord = {};
  for (const key of ['model', 'effort', 'sessionSummary', 'images', 'files', 'attachments']) {
    if (options[key] !== undefined) restricted[key] = options[key];
  }
  const toolsSettings = (options.toolsSettings ?? {}) as AnyRecord;
  restricted.toolsSettings = {
    // A rule such as `Bash` approves every command, which is the bypass under another name.
    allowedTools: access.allowBypass && Array.isArray(toolsSettings.allowedTools) ? toolsSettings.allowedTools : [],
    disallowedTools: Array.isArray(toolsSettings.disallowedTools) ? toolsSettings.disallowedTools : [],
    skipPermissions: access.allowBypass && toolsSettings.skipPermissions === true,
  };
  restricted.permissionMode = restrictPermissionMode(access, options.permissionMode);
  // Without this, 'default' means the server user's own Claude settings, which may skip approvals.
  if (!access.allowBypass) restricted.enforcePermissionMode = true;
  return restricted;
}

const changeListeners = new Set<(userId: number) => void>();

/** Used by the WebSocket module to drop an account's connections once it may do less than before. */
export function onAccountAccessChanged(listener: (userId: number) => void): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

/** Used by this module's account management after every change to an account. */
export function announceAccountAccessChanged(userId: number): void {
  for (const listener of changeListeners) listener(userId);
}

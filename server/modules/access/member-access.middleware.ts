import path from 'node:path';

import express from 'express';
import type { Request, RequestHandler, Response } from 'express';

import { getAccountAccess, restrictPermissionMode } from '@/modules/access/account-access.service.js';
import { projectsDb, sessionsDb } from '@/modules/database/index.js';
import type { AccountAccess } from '@/shared/types.js';

type Rule = (access: AccountAccess, request: Request, response: Response) => boolean;

const isPresent = (value: unknown): boolean => value !== undefined && value !== null && value !== '';

const param = (request: Request, name: string): string => String(request.params[name] ?? '');

/** Values a handler could read as the wanted parameter, wherever the client put it. */
function readInputs(request: Request, name: string): unknown[] {
  const body = (request.body ?? {}) as Record<string, unknown>;
  return [request.query[name], body[name]].filter(isPresent);
}

const allow: Rule = () => true;

const projectParam: Rule = (access, request) => access.canAccessProject(param(request, 'projectId'));

const sessionParam: Rule = (access, request) => access.canAccessSession(param(request, 'sessionId'));

/** For the choices a composer stores just before its session row exists: there is nothing to protect yet. */
const sessionParamOrNew: Rule = (access, request) =>
  !sessionsDb.getSessionById(param(request, 'sessionId')) || access.canAccessSession(param(request, 'sessionId'));

const projectInput: Rule = (access, request) => {
  const projects = readInputs(request, 'project');
  return projects.length > 0
    && projects.every((project) => typeof project === 'string' && access.canAccessProject(project));
};

const sessionInput: Rule = (access, request) => {
  const sessions = readInputs(request, 'sessionId');
  return sessions.length > 0
    && sessions.every((sessionId) => typeof sessionId === 'string' && access.canAccessSession(sessionId));
};

/** The folder may be left out where the answer then holds nothing of a project. */
const optionalPathInput = (name: string): Rule => (access, request) =>
  readInputs(request, name).every((value) => typeof value === 'string' && access.canAccessPath(value));

/**
 * File requests name a project and a path in it. The handlers also read
 * absolute paths elsewhere in the workspace, which members may not.
 */
const projectFile: Rule = (access, request) => {
  const projectPath = projectsDb.getProjectPathById(param(request, 'projectId'));
  if (!projectPath || !access.canAccessPath(projectPath)) return false;
  return ['filePath', 'path', 'oldPath', 'targetPath']
    .flatMap((name) => readInputs(request, name))
    .every((value) => typeof value === 'string' && access.canAccessPath(path.resolve(projectPath, value)));
};

/** Which account the CLI is signed in with is the server owner's business. */
const withoutAccountEmail: Rule = (_access, _request, response) => {
  const sendJson = response.json.bind(response);
  response.json = (body: { data?: { email?: unknown } }) =>
    sendJson(body?.data?.email ? { ...body, data: { ...body.data, email: null } } : body);
  return true;
};

/** Offers only the modes the account may use, so the composer does not show the others. */
const withoutUnattendedModes: Rule = (access, _request, response) => {
  if (access.allowBypass) return true;
  const restrict = <T extends { permissionModes?: string[] }>(capabilities: T): T => (
    Array.isArray(capabilities?.permissionModes)
      ? { ...capabilities, permissionModes: capabilities.permissionModes.filter((mode) => restrictPermissionMode(access, mode) === mode) }
      : capabilities
  );
  const sendJson = response.json.bind(response);
  response.json = (body: { data?: { providers?: { permissionModes?: string[] }[]; permissionModes?: string[] } }) => sendJson(
    body?.data
      ? { ...body, data: Array.isArray(body.data.providers) ? { ...body.data, providers: body.data.providers.map(restrict) } : restrict(body.data) }
      : body,
  );
  return true;
};

const newSession: Rule = (access, request) => {
  const body = (request.body ?? {}) as Record<string, unknown>;
  if (typeof body.projectPath !== 'string' || !access.canAccessPath(body.projectPath)) return false;
  if (body.permissionMode !== undefined) body.permissionMode = restrictPermissionMode(access, body.permissionMode);
  return true;
};

const sessionPermissionMode: Rule = (access, request, response) => {
  const mode: unknown = request.body?.permissionMode;
  return sessionParamOrNew(access, request, response)
    && (!isPresent(mode) || restrictPermissionMode(access, mode) === mode);
};

const command: Rule = (access, request) => {
  const context = request.body?.context as Record<string, unknown> | undefined;
  return [request.body?.projectPath, context?.projectPath]
    .filter(isPresent)
    .every((value) => typeof value === 'string' && access.canAccessPath(value));
};

/**
 * Everything a member may request. A request that matches nothing here is
 * refused, so an endpoint added later stays closed until it gets a rule.
 *
 * Lists (projects, recent, running, archived and pinned sessions, search) are
 * allowed because their handlers leave out what the account may not see.
 */
function createMemberRules(): express.Router {
  const rules = express.Router();
  const permit = (method: 'get' | 'post' | 'put' | 'patch' | 'delete' | 'all', route: string, rule: Rule) => {
    rules[method](route, (request, response, next) => {
      // Leaves the rules on a yes; a no must not fall through to a broader rule.
      if (rule(getAccountAccess(readUserId(request)), request, response)) next('router');
      else refuse(response);
    });
  };

  permit('get', '/api/file-tree/upload-limits', allow);
  permit('all', '/api/file-tree/projects/:projectId/*', projectFile);

  permit('get', '/api/projects', allow);
  permit('get', '/api/projects/archived', allow);
  permit('get', '/api/projects/:projectId/sessions', projectParam);
  permit('get', '/api/projects/:projectId/taskmaster', projectParam);

  permit('all', '/api/git/*', projectInput);
  // Creating, opening or merging a worktree works in folders beside the project.
  permit('get', '/api/worktrees', projectInput);

  permit('get', '/api/taskmaster/installation-status', allow);
  permit('get', '/api/taskmaster/prd-templates', allow);
  for (const action of ['tasks', 'prd', 'init', 'add-task', 'parse-prd', 'apply-template']) {
    permit('all', `/api/taskmaster/${action}/:projectId`, projectParam);
  }
  permit('get', '/api/taskmaster/prd/:projectId/:fileName', projectParam);
  permit('put', '/api/taskmaster/update-task/:projectId/:taskId', projectParam);

  permit('post', '/api/commands/list', command);
  permit('post', '/api/commands/execute', command);

  // These belong to the account itself; their handlers look only at its own rows.
  // Except this one, which answers with the server owner's Git identity.
  permit('all', '/api/user/git-config', () => false);
  permit('all', '/api/user/*', allow);
  permit('all', '/api/notifications/*', allow);
  permit('get', '/api/settings/notification-preferences', allow);
  permit('put', '/api/settings/notification-preferences', allow);
  permit('get', '/api/settings/push/vapid-public-key', allow);
  permit('post', '/api/settings/push/subscribe', allow);
  permit('post', '/api/settings/push/unsubscribe', allow);
  permit('get', '/api/scheduled-messages', (access, request, response) =>
    !isPresent(request.query.sessionId) || sessionInput(access, request, response));
  permit('post', '/api/scheduled-messages', sessionInput);
  permit('delete', '/api/scheduled-messages/:id', allow);
  permit('post', '/api/previews', (access, request) =>
    typeof request.body?.projectId === 'string' && access.canAccessProject(request.body.projectId));
  permit('delete', '/api/previews/:id', allow);

  // Uploads get unguessable names, which only the messages of a session mention.
  permit('all', '/api/assets/*', allow);
  permit('all', '/api/voice/*', allow);
  permit('get', '/api/system/keep-awake', allow);
  permit('get', '/api/system/source', allow);

  permit('get', '/api/providers/capabilities', withoutUnattendedModes);
  permit('post', '/api/providers/sessions', newSession);
  for (const list of ['running', 'recent', 'archived', 'pinned']) {
    permit('get', `/api/providers/sessions/${list}`, allow);
  }
  permit('get', '/api/providers/search/sessions', allow);
  permit('all', '/api/providers/sessions/:sessionId', sessionParam);
  permit('all', '/api/providers/sessions/:sessionId/*', sessionParam);
  permit('get', '/api/providers/:provider/auth/status', withoutAccountEmail);
  permit('get', '/api/providers/:provider/cli', allow);
  permit('get', '/api/providers/:provider/models', allow);
  permit('get', '/api/providers/:provider/capabilities', withoutUnattendedModes);
  permit('get', '/api/providers/:provider/project-selection', optionalPathInput('workspacePath'));
  permit('get', '/api/providers/:provider/skills', optionalPathInput('workspacePath'));
  permit('all', '/api/providers/:provider/sessions/:sessionId/active-model', sessionParamOrNew);
  permit('post', '/api/providers/:provider/sessions/:sessionId/active-effort', sessionParamOrNew);
  permit('post', '/api/providers/:provider/sessions/:sessionId/active-permission-mode', sessionPermissionMode);

  rules.use((_request, response) => refuse(response));
  return rules;
}

function readUserId(request: Request): number | string | undefined {
  return (request as Request & { user?: { id?: number | string } }).user?.id;
}

function refuse(response: Response): void {
  response.status(403).json({
    success: false,
    error: { code: 'ACCESS_DENIED', message: 'Your account does not have access to this.' },
  });
}

const memberRules = createMemberRules();

/**
 * Used by the server entrypoint on every signed-in endpoint, after the body is
 * parsed and before the feature's own routes.
 */
export const enforceAccountAccess: RequestHandler = (request, response, next) => {
  if (getAccountAccess(readUserId(request)).isAdmin) {
    next();
    return;
  }

  // The rules are written with full paths, while a mounted request has lost its prefix.
  const { url, baseUrl, params } = request;
  request.url = request.originalUrl;
  request.baseUrl = '';
  memberRules(request, response, (error?: unknown) => {
    request.url = url;
    request.baseUrl = baseUrl;
    request.params = params;
    next(error);
  });
};

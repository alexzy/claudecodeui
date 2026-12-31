import type { AccountRole } from '@/shared/types.js';
import { AppError } from '@/shared/utils.js';

type AccountRow = {
  id: number;
  username: string;
  created_at: string;
  last_login: string | null;
  role: AccountRole;
  allow_shell: number;
  allow_bypass: number;
  is_active: number;
};

type AccountsDependencies = {
  users: {
    listAccounts(): AccountRow[];
    createUser(username: string, passwordHash: string, role: AccountRole): { id: number | bigint };
    completeOnboarding(userId: number): void;
    updateAccountSettings(userId: number, settings: { role: AccountRole; allowShell: boolean; allowBypass: boolean }): void;
    setActive(userId: number, isActive: boolean): void;
    updatePassword(userId: number, passwordHash: string): void;
  };
  projectAccess: {
    listPaths(userId: number): string[];
    replacePaths(userId: number, projectPaths: string[]): void;
  };
  isKnownProject(projectPath: string): boolean;
  hashPassword(password: string): Promise<string>;
  announceChange(userId: number): void;
};

type Account = {
  id: number;
  username: string;
  role: AccountRole;
  isActive: boolean;
  allowShell: boolean;
  allowBypass: boolean;
  projectPaths: string[];
  createdAt: string;
  lastLogin: string | null;
};

function invalid(message: string, code: string, statusCode = 400): AppError {
  return new AppError(message, { code, statusCode });
}

function readPassword(value: unknown): string {
  if (typeof value !== 'string' || value.length < 6) {
    throw invalid('The password must be at least 6 characters.', 'ACCOUNT_PASSWORD_TOO_SHORT');
  }
  return value;
}

function readOptionalBoolean(value: unknown, name: string): boolean | undefined {
  if (value !== undefined && typeof value !== 'boolean') throw invalid(`${name} must be a boolean.`, 'INVALID_ACCOUNT');
  return value;
}

/** Used by this module's composition root for the administrator's account management. */
export function createAccountsService({ users, projectAccess, ...dependencies }: AccountsDependencies) {
  function toAccount(row: AccountRow): Account {
    return {
      id: row.id,
      username: row.username,
      role: row.role,
      isActive: Boolean(row.is_active),
      allowShell: Boolean(row.allow_shell),
      allowBypass: Boolean(row.allow_bypass),
      projectPaths: projectAccess.listPaths(row.id),
      createdAt: row.created_at,
      lastLogin: row.last_login,
    };
  }

  function getAccount(userId: number): Account {
    const row = users.listAccounts().find((account) => account.id === userId);
    if (!row) throw invalid('Account not found.', 'ACCOUNT_NOT_FOUND', 404);
    return toAccount(row);
  }

  /** Checks every field before anything is written, so a refused request changes nothing. */
  function readChanges(input: Record<string, unknown>, current: Account) {
    if (input.role !== undefined && input.role !== 'admin' && input.role !== 'member') {
      throw invalid('role must be "admin" or "member".', 'INVALID_ACCOUNT');
    }
    const next = {
      role: (input.role as AccountRole | undefined) ?? current.role,
      isActive: readOptionalBoolean(input.isActive, 'isActive') ?? current.isActive,
      allowShell: readOptionalBoolean(input.allowShell, 'allowShell') ?? current.allowShell,
      allowBypass: readOptionalBoolean(input.allowBypass, 'allowBypass') ?? current.allowBypass,
      projectPaths: current.projectPaths,
    };
    if (input.projectPaths !== undefined) {
      const paths = input.projectPaths;
      if (!Array.isArray(paths) || !paths.every((entry): entry is string => typeof entry === 'string')) {
        throw invalid('projectPaths must be a list of folders.', 'INVALID_ACCOUNT');
      }
      // A folder granted earlier may have left the project list since; it stays valid.
      const unknown = paths.find((entry) => !current.projectPaths.includes(entry) && !dependencies.isKnownProject(entry));
      if (unknown !== undefined) throw invalid(`"${unknown}" is not a project.`, 'ACCOUNT_PROJECT_UNKNOWN');
      next.projectPaths = paths;
    }
    return next;
  }

  function apply(userId: number, current: Account, next: ReturnType<typeof readChanges>): Account {
    users.updateAccountSettings(userId, next);
    if (next.isActive !== current.isActive) users.setActive(userId, next.isActive);
    projectAccess.replacePaths(userId, next.projectPaths);
    return getAccount(userId);
  }

  return {
    list(): Account[] {
      return users.listAccounts().map(toAccount);
    },

    async create(input: Record<string, unknown>): Promise<Account> {
      const username = typeof input.username === 'string' ? input.username.trim() : '';
      if (username.length < 3) throw invalid('The username must be at least 3 characters.', 'ACCOUNT_USERNAME_TOO_SHORT');
      const password = readPassword(input.password);
      const blank: Account = {
        id: 0, username, role: 'member', isActive: true, allowShell: false, allowBypass: false,
        projectPaths: [], createdAt: '', lastLogin: null,
      };
      const next = readChanges(input, blank);
      const passwordHash = await dependencies.hashPassword(password);
      if (users.listAccounts().some((account) => account.username.toLowerCase() === username.toLowerCase())) {
        throw invalid('That username is already taken.', 'ACCOUNT_USERNAME_TAKEN', 409);
      }
      const userId = Number(users.createUser(username, passwordHash, next.role).id);
      // Onboarding connects the server's own CLIs, which is not a new account's task.
      users.completeOnboarding(userId);
      return apply(userId, blank, next);
    },

    update(userId: number, input: Record<string, unknown>): Account {
      const current = getAccount(userId);
      const next = readChanges(input, current);
      const isLastAdmin = current.role === 'admin' && current.isActive
        && !users.listAccounts().some((row) => row.id !== userId && row.role === 'admin' && row.is_active);
      if (isLastAdmin && (next.role !== 'admin' || !next.isActive)) {
        throw invalid('The last administrator cannot be disabled or made a member.', 'LAST_ADMIN', 409);
      }
      const account = apply(userId, current, next);
      dependencies.announceChange(userId);
      return account;
    },

    async resetPassword(userId: number, password: unknown): Promise<void> {
      const accountId = getAccount(userId).id;
      users.updatePassword(accountId, await dependencies.hashPassword(readPassword(password)));
      dependencies.announceChange(accountId);
    },
  };
}

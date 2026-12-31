import type { AccountRole } from '@/shared/types.js';
import { AppError } from '@/shared/utils.js';

type AuthUser = {
  id: number | bigint;
  username: string;
};

type AuthLoginUser = AuthUser & { password_hash: string };

/** The account columns that decide what the interface offers; the server checks each request itself. */
type AuthAccountColumns = { role?: AccountRole; allow_shell?: number; allow_bypass?: number };

type AuthDependencies = {
  users: {
    hasUsers(): boolean;
    createUser(username: string, passwordHash: string): AuthUser;
    getUserByUsername(username: string): AuthLoginUser | undefined;
    updateLastLogin(userId: number): void;
    getUserById(userId: number): AuthUser | undefined;
    getPasswordHash(userId: number): string | undefined;
    updatePassword(userId: number, passwordHash: string): void;
  };
  /** Closes what the account still has open under its old login. */
  announceAccountChange(userId: number): void;
  transaction: {
    begin(): void;
    commit(): void;
    rollback(): void;
  };
  hashPassword(password: string): Promise<string>;
  comparePassword(password: string, passwordHash: string): Promise<boolean>;
  generateToken(user: AuthUser): string;
};

function numericUserId(userId: number | bigint): number {
  return Number(userId);
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === 'object'
    && error !== null
    && 'code' in error
    && error.code === 'SQLITE_CONSTRAINT_UNIQUE';
}

/** The user as the client sees it: no password hash, and its permissions under readable names. */
function describeUser(user: AuthUser & AuthAccountColumns) {
  const isAdmin = user.role === 'admin';
  return {
    id: user.id,
    username: user.username,
    role: user.role ?? 'member',
    allowShell: isAdmin || Boolean(user.allow_shell),
    allowBypass: isAdmin || Boolean(user.allow_bypass),
  };
}

/**
 * Creates the Auth application service around explicit persistence, crypto,
 * transaction, and token dependencies.
 */
export function createAuthService(dependencies: AuthDependencies) {
  return {
    getStatus() {
      return {
        needsSetup: !dependencies.users.hasUsers(),
        isAuthenticated: false,
      };
    },

    async register(usernameInput: unknown, passwordInput: unknown) {
      const username = typeof usernameInput === 'string' ? usernameInput : '';
      const password = typeof passwordInput === 'string' ? passwordInput : '';

      if (!username || !password) {
        throw new AppError('Username and password are required', {
          code: 'AUTH_CREDENTIALS_REQUIRED',
          statusCode: 400,
        });
      }
      if (username.length < 3 || password.length < 6) {
        throw new AppError(
          'Username must be at least 3 characters, password at least 6 characters',
          { code: 'AUTH_CREDENTIALS_TOO_SHORT', statusCode: 400 },
        );
      }

      dependencies.transaction.begin();
      try {
        if (dependencies.users.hasUsers()) {
          throw new AppError('An account already exists. Ask an administrator for one.', {
            code: 'AUTH_USER_ALREADY_CONFIGURED',
            statusCode: 403,
          });
        }

        const passwordHash = await dependencies.hashPassword(password);
        const user = dependencies.users.createUser(username, passwordHash);
        const token = dependencies.generateToken(user);
        dependencies.transaction.commit();
        dependencies.users.updateLastLogin(numericUserId(user.id));

        return {
          success: true,
          user: describeUser({ ...user, role: 'admin' }),
          token,
        };
      } catch (error) {
        dependencies.transaction.rollback();
        if (isUniqueConstraintError(error)) {
          throw new AppError('Username already exists', {
            code: 'AUTH_USERNAME_CONFLICT',
            statusCode: 409,
          });
        }
        throw error;
      }
    },

    async login(usernameInput: unknown, passwordInput: unknown) {
      const username = typeof usernameInput === 'string' ? usernameInput : '';
      const password = typeof passwordInput === 'string' ? passwordInput : '';
      if (!username || !password) {
        throw new AppError('Username and password are required', {
          code: 'AUTH_CREDENTIALS_REQUIRED',
          statusCode: 400,
        });
      }

      const user = dependencies.users.getUserByUsername(username);
      const validPassword = user
        ? await dependencies.comparePassword(password, user.password_hash)
        : false;
      if (!user || !validPassword) {
        throw new AppError('Invalid username or password', {
          code: 'AUTH_INVALID_CREDENTIALS',
          statusCode: 401,
        });
      }

      dependencies.users.updateLastLogin(numericUserId(user.id));
      return {
        success: true,
        user: describeUser(user),
        token: dependencies.generateToken(user),
      };
    },

    /** Replaces the user's own password. Every login made with the old one ends; the caller gets a new one. */
    async changePassword(userId: number, currentPassword: unknown, newPassword: unknown) {
      const passwordHash = dependencies.users.getPasswordHash(userId);
      if (typeof currentPassword !== 'string' || !passwordHash
        || !(await dependencies.comparePassword(currentPassword, passwordHash))) {
        // Not a 401: the client takes that for an ended session.
        throw new AppError('The current password is wrong.', { code: 'AUTH_CURRENT_PASSWORD_WRONG', statusCode: 400 });
      }
      if (typeof newPassword !== 'string' || newPassword.length < 6) {
        throw new AppError('The new password must be at least 6 characters.', {
          code: 'AUTH_CREDENTIALS_TOO_SHORT', statusCode: 400,
        });
      }
      dependencies.users.updatePassword(userId, await dependencies.hashPassword(newPassword));
      dependencies.announceAccountChange(userId);
      return { token: dependencies.generateToken(dependencies.users.getUserById(userId) as AuthUser) };
    },

    getCurrentUser(user: unknown) {
      return { user: describeUser(user as AuthUser & AuthAccountColumns) };
    },

    refreshSession(user: unknown) {
      if (
        typeof user !== 'object'
        || user === null
        || !('id' in user)
        || !('username' in user)
        || (typeof user.id !== 'number' && typeof user.id !== 'bigint')
        || typeof user.username !== 'string'
      ) {
        throw new AppError('Authenticated user is required', {
          code: 'AUTH_USER_REQUIRED',
          statusCode: 401,
        });
      }

      return { token: dependencies.generateToken(user as AuthUser) };
    },

    logout() {
      return { success: true, message: 'Logged out successfully' };
    },
  };
}

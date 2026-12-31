/**
 * User repository.
 *
 * Provides typed CRUD operations for the `users` table.
 * What an account may do is decided by the Access module, not here.
 */

import { getConnection } from '@/modules/database/connection.js';
import type { AccountRole } from '@/shared/types.js';

type UserRow = {
  id: number;
  username: string;
  password_hash: string;
  created_at: string;
  last_login: string | null;
  is_active: number;
  git_name: string | null;
  git_email: string | null;
  has_completed_onboarding: number;
  role: AccountRole;
  allow_shell: number;
  allow_bypass: number;
  token_version: number;
};

type UserPublicRow = Pick<
  UserRow,
  'id' | 'username' | 'created_at' | 'last_login' | 'role' | 'allow_shell' | 'allow_bypass' | 'token_version'
>;

const PUBLIC_COLUMNS = 'id, username, created_at, last_login, role, allow_shell, allow_bypass, token_version';

type AccountSettings = { role: AccountRole; allowShell: boolean; allowBypass: boolean };

type UserGitConfig = {
  git_name: string | null;
  git_email: string | null;
};

type CreateUserResult = {
  id: number | bigint;
  username: string;
};

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const userDb = {
  /** Returns true if at least one user exists in the database. */
  hasUsers(): boolean {
    const db = getConnection();
    const row = db.prepare('SELECT COUNT(*) as count FROM users').get() as {
      count: number;
    };
    return row.count > 0;
  },

  /** Inserts a new user, a member unless told otherwise, and returns the created ID + username. */
  createUser(username: string, passwordHash: string, role: AccountRole = 'member'): CreateUserResult {
    const db = getConnection();
    const result = db
      .prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)')
      .run(username, passwordHash, role);
    return { id: result.lastInsertRowid, username };
  },

  /**
   * Looks up an active user by username.
   * Returns the full row (including password hash) for auth verification.
   */
  getUserByUsername(username: string): UserRow | undefined {
    const db = getConnection();
    return db
      .prepare('SELECT * FROM users WHERE username = ? AND is_active = 1')
      .get(username) as UserRow | undefined;
  },

  /** Updates the last_login timestamp. Non-fatal — logs but does not throw. */
  updateLastLogin(userId: number): void {
    try {
      const db = getConnection();
      db.prepare(
        'UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?'
      ).run(userId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Failed to update last login', { error: message });
    }
  },

  /** Returns public user fields by ID (no password hash). */
  getUserById(userId: number): UserPublicRow | undefined {
    const db = getConnection();
    return db
      .prepare(
        `SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ? AND is_active = 1`
      )
      .get(userId) as UserPublicRow | undefined;
  },

  /** Returns the first active user. Used for single-user mode lookups. */
  getFirstUser(): UserPublicRow | undefined {
    const db = getConnection();
    return db
      .prepare(
        `SELECT ${PUBLIC_COLUMNS} FROM users WHERE is_active = 1 LIMIT 1`
      )
      .get() as UserPublicRow | undefined;
  },

  /** Every account, disabled ones included, for the administrator's list. */
  listAccounts(): (UserPublicRow & { is_active: number })[] {
    return getConnection()
      .prepare(`SELECT ${PUBLIC_COLUMNS}, is_active FROM users ORDER BY id`)
      .all() as (UserPublicRow & { is_active: number })[];
  },

  updateAccountSettings(userId: number, settings: AccountSettings): void {
    getConnection()
      .prepare('UPDATE users SET role = ?, allow_shell = ?, allow_bypass = ? WHERE id = ?')
      .run(settings.role, settings.allowShell ? 1 : 0, settings.allowBypass ? 1 : 0, userId);
  },

  /** Disabling also ends the account's logins, so enabling it again does not bring old ones back. */
  setActive(userId: number, isActive: boolean): void {
    getConnection()
      .prepare('UPDATE users SET is_active = ?, token_version = token_version + ? WHERE id = ?')
      .run(isActive ? 1 : 0, isActive ? 0 : 1, userId);
  },

  getPasswordHash(userId: number): string | undefined {
    const row = getConnection().prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(userId) as { password_hash: string } | undefined;
    return row?.password_hash;
  },

  /** Stores a new password and ends every login made with the old one. */
  updatePassword(userId: number, passwordHash: string): void {
    getConnection()
      .prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?')
      .run(passwordHash, userId);
  },

  /** Stores the user's preferred git name and email. */
  updateGitConfig(
    userId: number,
    gitName: string,
    gitEmail: string
  ): void {
    const db = getConnection();
    db.prepare('UPDATE users SET git_name = ?, git_email = ? WHERE id = ?').run(
      gitName,
      gitEmail,
      userId
    );
  },

  /** Retrieves the user's git identity (name + email). */
  getGitConfig(userId: number): UserGitConfig | undefined {
    const db = getConnection();
    return db
      .prepare('SELECT git_name, git_email FROM users WHERE id = ?')
      .get(userId) as UserGitConfig | undefined;
  },

  /** Marks onboarding as complete for the given user. */
  completeOnboarding(userId: number): void {
    const db = getConnection();
    db.prepare(
      'UPDATE users SET has_completed_onboarding = 1 WHERE id = ?'
    ).run(userId);
  },

  /** Returns true if the user has finished the onboarding flow. */
  hasCompletedOnboarding(userId: number): boolean {
    const db = getConnection();
    const row = db
      .prepare('SELECT has_completed_onboarding FROM users WHERE id = ?')
      .get(userId) as { has_completed_onboarding: number } | undefined;
    return row?.has_completed_onboarding === 1;
  },
};

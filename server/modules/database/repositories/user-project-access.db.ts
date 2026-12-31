import { getConnection } from '@/modules/database/connection.js';

/** Access uses this repository for the folders each member account may work in. */
export const userProjectAccessDb = {
  listPaths(userId: number): string[] {
    const rows = getConnection()
      .prepare('SELECT project_path FROM user_project_access WHERE user_id = ? ORDER BY project_path')
      .all(userId) as { project_path: string }[];
    return rows.map((row) => row.project_path);
  },

  /** Replaces the account's whole list, so what the administrator saved is exactly what applies. */
  replacePaths(userId: number, projectPaths: string[]): void {
    const db = getConnection();
    db.transaction(() => {
      db.prepare('DELETE FROM user_project_access WHERE user_id = ?').run(userId);
      const insert = db.prepare('INSERT OR IGNORE INTO user_project_access (user_id, project_path) VALUES (?, ?)');
      for (const projectPath of projectPaths) insert.run(userId, projectPath);
    })();
  },
};

import { getConnection } from '@/modules/database/connection.js';

/** Preview uses this repository to keep each user's links to page folders, which last until they are revoked. */
export const previewLinksDb = {
  get(linkId: string): { rootPath: string; userId: number } | null {
    const row = getConnection().prepare('SELECT root_path, user_id FROM preview_links WHERE link_id = ?')
      .get(linkId) as { root_path: string; user_id: number } | undefined;
    return row ? { rootPath: row.root_path, userId: row.user_id } : null;
  },

  /** Keeps the link a user already has to a folder, so one shared earlier goes on working; returns the id in use. */
  findOrCreate(userId: number, rootPath: string, newLinkId: string): string {
    const db = getConnection();
    db.prepare(`
      INSERT INTO preview_links (link_id, user_id, root_path) VALUES (?, ?, ?)
      ON CONFLICT(user_id, root_path) DO NOTHING
    `).run(newLinkId, userId, rootPath);
    return (db.prepare('SELECT link_id FROM preview_links WHERE user_id = ? AND root_path = ?')
      .get(userId, rootPath) as { link_id: string }).link_id;
  },

  /** Returns false when the user has no such link. */
  delete(userId: number, linkId: string): boolean {
    return getConnection().prepare('DELETE FROM preview_links WHERE user_id = ? AND link_id = ?')
      .run(userId, linkId).changes > 0;
  },
};

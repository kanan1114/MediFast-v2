import { query } from "../db.js";
import { notFound } from "../utils/httpError.js";

export async function list(userId) {
  const [items, unread] = await Promise.all([
    query(
      `SELECT notification_id,title,body,link,read_at,created_at FROM notifications
       WHERE user_id=$1 ORDER BY created_at DESC, notification_id DESC LIMIT 30`,
      [userId]
    ),
    query("SELECT COUNT(*)::int AS n FROM notifications WHERE user_id=$1 AND read_at IS NULL", [userId])
  ]);
  return { notifications: items.rows, unread: unread.rows[0].n };
}

export async function markRead(userId, id) {
  const { rowCount } = await query(
    "UPDATE notifications SET read_at=COALESCE(read_at,NOW()) WHERE notification_id=$1 AND user_id=$2",
    [id, userId]
  );
  if (!rowCount) throw notFound("Notification not found");
}

export async function markAllRead(userId) {
  await query("UPDATE notifications SET read_at=NOW() WHERE user_id=$1 AND read_at IS NULL", [userId]);
}

export async function create(userIds, { title, body = null, link = null }) {
  const ids = [...new Set([].concat(userIds).filter(Boolean))];
  if (!ids.length) return [];
  const { rows } = await query(
    `INSERT INTO notifications(user_id,title,body,link)
     SELECT unnest($1::int[]),$2,$3,$4 RETURNING notification_id,user_id`,
    [ids, title, body, link]
  );
  return rows;
}

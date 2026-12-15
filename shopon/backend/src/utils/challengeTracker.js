import { query } from '../db/pool.js';

export async function createNotification({ userId, type = 'shopping', title, body, meta = {} }) {
  if (!userId) return null;
  const res = await query(
    `INSERT INTO notifications (user_id, type, title, body, meta)
     VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING *`,
    [userId, type, title, body, JSON.stringify(meta)]
  );
  return res.rows[0];
}

export async function recordChallengeProgress(userId, actionType, increment = 1) {
  if (!userId) return;
  const challenges = await query(
    'SELECT * FROM challenges WHERE action_type = $1 AND is_active = true',
    [actionType]
  );
  for (const ch of challenges.rows) {
    const existing = await query(
      'SELECT * FROM user_challenges WHERE user_id = $1 AND challenge_id = $2',
      [userId, ch.id]
    );
    if (existing.rows.length === 0) {
      const progress = Math.min(increment, ch.target_count);
      const completed = progress >= ch.target_count;
      await query(
        `INSERT INTO user_challenges (user_id, challenge_id, progress, completed)
         VALUES ($1, $2, $3, $4)`,
        [userId, ch.id, progress, completed]
      );
    } else {
      const row = existing.rows[0];
      const nextProgress = Math.min(row.progress + increment, ch.target_count);
      const completed = nextProgress >= ch.target_count;
      await query(
        `UPDATE user_challenges SET progress = $1, completed = $2 WHERE id = $3`,
        [nextProgress, completed, row.id]
      );
    }
  }
}

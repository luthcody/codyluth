import { db } from './cloudflare';

/** Notes that a group has now had a question or an idea, so it gets others first. Goes in a batch. */
export const markSeen = (group: string, deck: 'most-likely' | 'telephone', key: string, now: number) =>
  db()
    .prepare(
      `INSERT INTO seen_texts (group_id, deck, key, dealt_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (group_id, deck, key) DO UPDATE SET dealt_at = excluded.dealt_at`
    )
    .bind(group, deck, key, now);

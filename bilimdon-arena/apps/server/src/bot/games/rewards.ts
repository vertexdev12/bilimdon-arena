import { db, schema } from '../../db/client';
import { rewardPlayer } from '../../modules/gameResults';
import type { FinishInfo } from '../rounds/types';

/** O'yin tugaganda: ballar umumiy/guruh reytingiga, tangalar, streak, referal progress (hammasi serverda). */
export async function rewardChatGame({ chatId, spec, token, startedAt, standings }: FinishInfo) {
  const groupId = chatId < 0 ? chatId : null; // shaxsiy chatdagi o'yin guruh reytingiga kirmaydi
  if (groupId) await db.insert(schema.groups).values({ id: groupId, title: 'Guruh' }).onConflictDoNothing();
  const durationSec = Math.round((Date.now() - startedAt) / 1000);
  for (const s of standings) {
    await rewardPlayer({
      userId: s.userId, points: s.points, gameSlug: spec.slug, groupId,
      // referal: kamida 1 ta to'g'ri javob bergan o'yin "to'liq" hisoblanadi
      reason: s.correct > 0 ? 'normal' : 'abandoned', durationSec, refId: `chat:${chatId}:${token}`,
    }).catch((e) => console.error('[rewardChatGame]', e));
  }
}

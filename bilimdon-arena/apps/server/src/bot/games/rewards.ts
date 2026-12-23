import { db, schema } from '../../db/client';
import { rewardPlayer } from '../../modules/gameResults';
import type { FinishInfo } from '../rounds/types';
import { recordQuizResult } from '../../modules/tournaments';

/** O'yin tugaganda: ballar umumiy/guruh reytingiga, tangalar, streak, referal progress (hammasi serverda). */
export async function rewardChatGame({ chatId, spec, token, startedAt, standings }: FinishInfo) {
  if (spec.tournamentId) {
    // turnir o'yini (shaxsiy chat): natija turnir jadvaliga; umumiy reytingga ham ball qo'shiladi
    for (const s of standings) await recordQuizResult(spec.tournamentId, s.userId, s.correct, s.totalMs).catch((e) => console.error('[tournament result]', e));
  }
  const groupId = chatId < 0 ? chatId : null; // shaxsiy chatdagi o'yin guruh reytingiga kirmaydi
  if (groupId) await db.insert(schema.groups).values({ id: groupId, title: 'Guruh' }).onConflictDoNothing();
  const durationSec = Math.round((Date.now() - startedAt) / 1000);
  // Katta guruhda yuzlab o'yinchi bo'lishi mumkin — 8 tadan parallel yoziladi
  await forEachLimit(standings, 8, async (s) => {
    await rewardPlayer({
      userId: s.userId, points: s.points, gameSlug: spec.slug, groupId,
      // referal: kamida 1 ta to'g'ri javob bergan o'yin "to'liq" hisoblanadi
      reason: s.correct > 0 ? 'normal' : 'abandoned', durationSec, refId: `chat:${chatId}:${token}`,
    }).catch((e) => console.error('[rewardChatGame]', e));
  });
}

/** Ro'yxatni ko'pi bilan `limit` ta parallel ishlov bilan aylanib chiqadi */
export async function forEachLimit<T>(items: T[], limit: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  const worker = async () => { while (i < items.length) await fn(items[i++]!); };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

import { eq } from 'drizzle-orm';
import { db, schema } from '../../db/client';
import { UserError } from '../rounds/engine';
import { esc } from '../rounds/render';
import type { ChatGame } from './types';
import { meta } from './meta';

/** /mytest <kod> — foydalanuvchi Mini App'da yaratgan yopiq test */
export const ugcGame: ChatGame = {
  slug: 'ugc',
  async build({ chatId, arg }) {
    const code = arg.trim();
    if (!code) throw new UserError("Foydalanish: /mytest <kod>. Test Mini App'da yaratiladi.");
    const quiz = await db.query.quizzes.findFirst({ where: eq(schema.quizzes.inviteCode, code) });
    if (!quiz) throw new UserError('Test topilmadi.');
    const link = await db.query.userCustomQuizzes.findFirst({ where: eq(schema.userCustomQuizzes.quizId, quiz.id) });
    if (link?.allowedChatId && link.allowedChatId !== chatId) throw new UserError('🔒 Bu test boshqa guruh uchun yaratilgan.');
    const qs = await db.select().from(schema.questions).where(eq(schema.questions.quizId, quiz.id));
    return {
      ...meta('ugc'),
      title: quiz.title,
      roundMs: quiz.timeLimitSec * 1000,
      rounds: qs.map((q) => ({ kind: 'choice' as const, prompt: `<b>${esc(q.text)}</b>`, options: q.options, correct: q.correctIndex })),
    };
  },
};

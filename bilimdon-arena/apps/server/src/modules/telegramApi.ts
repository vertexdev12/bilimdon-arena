import { Api } from 'grammy';
import { env } from '../config/env';
/** Bot API mijozi (REST/WS ichida getChatMember, createInvoiceLink uchun). */
export const tgApi = new Api(env.BOT_TOKEN || '0:dev');

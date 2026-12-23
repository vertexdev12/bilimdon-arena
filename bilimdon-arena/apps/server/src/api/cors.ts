/** CORS: Mini App (Vercel) → API (Railway). @fastify/cors v10+ standarti faqat GET/HEAD/POST —
 *  admin panel PUT/PATCH/DELETE ishlatadi, shuning uchun usullar aniq ko'rsatiladi. */
export const API_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
export const corsOptions = (origin: string[]) => ({ origin, credentials: false, methods: API_METHODS });

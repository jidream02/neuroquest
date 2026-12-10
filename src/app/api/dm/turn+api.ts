import { dmConfigFromEnv, handleTurn } from '../../../../shared/dmService';
import { json, rateLimited, readJson } from '../../../server/apiGuard';

/**
 * POST /api/dm/turn — ход ИИ-мастера прямо на хостинге веб-версии.
 * Ключ GEMINI_API_KEY хранится в переменных окружения EAS (секрет), в бандл приложения не попадает.
 */
export async function POST(request: Request): Promise<Response> {
  const limited = rateLimited(request);
  if (limited) return limited;
  const read = await readJson(request);
  if (!read.ok) return read.res;
  try {
    const { status, json: body } = await handleTurn(dmConfigFromEnv(process.env), read.body);
    return json(body, status);
  } catch (e) {
    console.error('[api/dm/turn]', e);
    return json({ error: 'internal', message: 'Внутренняя ошибка сервера' }, 500);
  }
}

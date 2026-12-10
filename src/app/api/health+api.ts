import { dmConfigFromEnv, dmHealth } from '../../../shared/dmService';
import { json } from '../../server/apiGuard';

/** GET /api/health — тот же ответ, что у server/. Ключ ИИ берётся из окружения EAS Hosting. */
export function GET(): Response {
  return json(dmHealth(dmConfigFromEnv(process.env)));
}

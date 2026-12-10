import { TurnRequestSchema } from './dmProtocol';
import { SYSTEM_PROMPT, buildUserPrompt } from './dmPrompt';
import { askGemini, DmUnavailableError } from './gemini';
import { offlineDm } from './offlineDm';

/**
 * Ядро ИИ-мастера без привязки к фреймворку. Используется и отдельным сервером
 * (server/, Express), и API-маршрутами веб-версии (src/app/api, EAS Hosting) —
 * поэтому для игры с настоящим ИИ компьютер не нужен.
 */

export type DmMode = 'ai' | 'mock' | 'auto';

export interface DmConfig {
  apiKey: string;
  models: string[];
  /** mock — всегда офлайн-мастер; ai — только ИИ; auto — ИИ, а при сбое офлайн-мастер. */
  mode: DmMode;
}

export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_FALLBACK_MODEL = 'gemini-3.5-flash';

/** Настройки из переменных окружения (GEMINI_API_KEY, GEMINI_MODEL, …). */
export function dmConfigFromEnv(env: Record<string, string | undefined>): DmConfig {
  const apiKey = env.GEMINI_API_KEY?.trim() ?? '';
  const models = [env.GEMINI_MODEL || DEFAULT_MODEL, env.GEMINI_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL]
    .map((m) => m.trim())
    .filter(Boolean);
  const raw = env.DM_MODE?.trim();
  const mode: DmMode = raw === 'ai' || raw === 'mock' || raw === 'auto' ? raw : apiKey ? 'auto' : 'mock';
  return { apiKey, models, mode };
}

export function dmHealth(cfg: DmConfig) {
  return { ok: true, mode: cfg.mode, ai: cfg.mode !== 'mock' && cfg.apiKey.length > 0 };
}

/** Один ход мастера: проверка запроса → ИИ (или офлайн-мастер) → ответ. */
export async function handleTurn(cfg: DmConfig, body: unknown): Promise<{ status: number; json: unknown }> {
  const parsed = TurnRequestSchema.safeParse(body);
  if (!parsed.success) {
    return {
      status: 400,
      json: {
        error: 'invalid_request',
        message: 'Некорректные данные запроса',
        issues: parsed.error.issues.slice(0, 5).map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    };
  }
  const turn = parsed.data;

  if (cfg.mode === 'mock' || !cfg.apiKey || cfg.models.length === 0) {
    return { status: 200, json: { dm: offlineDm(turn), model: 'offline' } };
  }

  try {
    return { status: 200, json: await askGemini(cfg.apiKey, cfg.models, SYSTEM_PROMPT, buildUserPrompt(turn)) };
  } catch (e) {
    if (e instanceof DmUnavailableError && cfg.mode === 'auto') {
      return { status: 200, json: { dm: offlineDm(turn), model: 'offline' } };
    }
    return {
      status: 503,
      json: { error: 'dm_unavailable', message: 'ИИ-мастер временно недоступен, попробуйте ещё раз.' },
    };
  }
}

/**
 * Защита API-маршрутов веб-версии (EAS Hosting) — то же, что в server/ делают
 * express-rate-limit и express.json({ limit }). Код выполняется только на сервере.
 */

export const MAX_BODY_BYTES = 64 * 1024;
const WINDOW_MS = 60_000;
const LIMIT = 20;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cache-Control': 'no-store',
};

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...SECURITY_HEADERS, ...extra } });
}

// Лимит в памяти экземпляра: на serverless это «лучшее усилие», но от простого
// флуда с одного адреса защищает и не даёт быстро выжечь бесплатную квоту Gemini.
const hits = new Map<string, { count: number; reset: number }>();

export function rateLimited(request: Request): Response | null {
  const ip =
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  const entry = hits.get(ip);
  if (!entry || entry.reset <= now) {
    hits.set(ip, { count: 1, reset: now + WINDOW_MS });
    return null;
  }
  entry.count++;
  if (entry.count <= LIMIT) return null;
  return json(
    { error: 'rate_limited', message: 'Слишком много запросов, подождите минуту.' },
    429,
    { 'Retry-After': String(Math.ceil((entry.reset - now) / 1000)) },
  );
}

/** Читаем JSON с ограничением размера; null — тело слишком большое или не JSON. */
export async function readJson(request: Request): Promise<{ ok: true; body: unknown } | { ok: false; res: Response }> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY_BYTES) return { ok: false, res: json({ error: 'too_large', message: 'Запрос слишком большой' }, 413) };
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return { ok: false, res: json({ error: 'too_large', message: 'Запрос слишком большой' }, 413) };
  }
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, res: json({ error: 'bad_json', message: 'Некорректный JSON' }, 400) };
  }
}

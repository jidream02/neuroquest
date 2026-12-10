/**
 * Просмотр базы данных (только чтение) для экрана «База данных».
 * Те же правила, что в repo.ts: параметризованные запросы и фильтр по user_id —
 * пользователь видит только свои строки, даже в режиме просмотра БД.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

export const TABLES = ['users', 'characters', 'items', 'campaigns', 'messages', 'audit_log'] as const;
export type TableName = (typeof TABLES)[number];

export const TABLE_INFO: Record<TableName, { label: string; about: string }> = {
  users: { label: '👤 users', about: 'Аккаунты. Пароль хранится только как хэш PBKDF2 с солью.' },
  characters: { label: '🧙 characters', about: 'Герои пользователя: характеристики, HP, опыт, уровень.' },
  items: { label: '🎒 items', about: 'Инвентарь. Связь с героем через character_id.' },
  campaigns: { label: '🗺️ campaigns', about: 'Приключения: герой, мир, краткая память мастера (summary).' },
  messages: { label: '💬 messages', about: 'Ходы игры: реплики мастера, действия игрока, броски.' },
  audit_log: { label: '📜 audit_log', about: 'Журнал безопасности: входы, ошибки, бэкапы.' },
};

/** SQL каждого запроса показывается на экране как есть — его можно зачитать на защите. */
const QUERIES: Record<TableName, { sql: string; count: string }> = {
  users: {
    sql: `SELECT id, username,
       substr(password_hash, 1, 16) || '…' AS password_hash,
       substr(password_salt, 1, 12) || '…' AS password_salt,
       password_iter, failed_attempts, locked_until, created_at
FROM users
WHERE id = ?`,
    count: 'SELECT COUNT(*) AS n FROM users WHERE id = ?',
  },
  characters: {
    sql: `SELECT id, user_id, name, race_id, class_id, level, xp, hp, max_hp,
       str, dex, con, int, wis, cha, created_at, updated_at
FROM characters
WHERE user_id = ?
ORDER BY id DESC
LIMIT 100`,
    count: 'SELECT COUNT(*) AS n FROM characters WHERE user_id = ?',
  },
  items: {
    sql: `SELECT i.id, i.character_id, c.name AS hero, i.name, i.qty, i.created_at
FROM items i
JOIN characters c ON c.id = i.character_id
WHERE c.user_id = ?
ORDER BY i.id DESC
LIMIT 100`,
    count: 'SELECT COUNT(*) AS n FROM items i JOIN characters c ON c.id = i.character_id WHERE c.user_id = ?',
  },
  campaigns: {
    sql: `SELECT id, user_id, character_id, title, setting, status, turns,
       substr(summary, 1, 80) AS summary, created_at, updated_at
FROM campaigns
WHERE user_id = ?
ORDER BY id DESC
LIMIT 100`,
    count: 'SELECT COUNT(*) AS n FROM campaigns WHERE user_id = ?',
  },
  messages: {
    sql: `SELECT m.id, m.campaign_id, m.role,
       substr(m.content, 1, 100) AS content, m.created_at
FROM messages m
JOIN campaigns c ON c.id = m.campaign_id
WHERE c.user_id = ?
ORDER BY m.id DESC
LIMIT 100`,
    count: 'SELECT COUNT(*) AS n FROM messages m JOIN campaigns c ON c.id = m.campaign_id WHERE c.user_id = ?',
  },
  audit_log: {
    sql: `SELECT id, user_id, event, details, created_at
FROM audit_log
WHERE user_id = ?
ORDER BY id DESC
LIMIT 100`,
    count: 'SELECT COUNT(*) AS n FROM audit_log WHERE user_id = ?',
  },
};

export interface ColumnInfo {
  name: string;
  type: string;
  notnull: number;
  pk: number;
  dflt_value: string | null;
}

export interface ForeignKeyInfo {
  from: string;
  table: string;
  to: string;
  on_delete: string;
}

export interface TableView {
  name: TableName;
  sql: string;
  total: number;
  columns: string[];
  rows: Record<string, unknown>[];
  schema: ColumnInfo[];
  foreignKeys: ForeignKeyInfo[];
  createSql: string;
}

export async function inspectTable(db: SQLiteDatabase, userId: number, name: TableName): Promise<TableView> {
  const q = QUERIES[name];
  // Имя таблицы берётся только из белого списка TABLES, поэтому PRAGMA безопасна.
  if (!TABLES.includes(name)) throw new Error('Неизвестная таблица');
  const [rows, count, schema, fks, master] = await Promise.all([
    db.getAllAsync<Record<string, unknown>>(q.sql, userId),
    db.getFirstAsync<{ n: number }>(q.count, userId),
    db.getAllAsync<ColumnInfo>(`PRAGMA table_info(${name})`),
    db.getAllAsync<ForeignKeyInfo>(`PRAGMA foreign_key_list(${name})`),
    db.getFirstAsync<{ sql: string }>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", name),
  ]);
  const columns = rows.length ? Object.keys(rows[0]) : [];
  return {
    name,
    sql: q.sql,
    total: count?.n ?? 0,
    columns,
    rows,
    schema,
    foreignKeys: fks,
    createSql: (master?.sql ?? '').trim(),
  };
}

export interface DbOverview {
  version: number;
  foreignKeys: boolean;
  journalMode: string;
  counts: Record<TableName, number>;
}

export async function inspectOverview(db: SQLiteDatabase, userId: number): Promise<DbOverview> {
  const [v, fk, jm] = await Promise.all([
    db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'),
    db.getFirstAsync<{ foreign_keys: number }>('PRAGMA foreign_keys'),
    db.getFirstAsync<{ journal_mode: string }>('PRAGMA journal_mode'),
  ]);
  const counts = {} as Record<TableName, number>;
  for (const t of TABLES) {
    counts[t] = (await db.getFirstAsync<{ n: number }>(QUERIES[t].count, userId))?.n ?? 0;
  }
  return {
    version: v?.user_version ?? 0,
    foreignKeys: (fk?.foreign_keys ?? 0) === 1,
    journalMode: jm?.journal_mode ?? '?',
    counts,
  };
}

/** Время в БД хранится как миллисекунды (Date.now()) — показываем по-человечески. */
export function formatCell(column: string, value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number' && (column.endsWith('_at') || column === 'locked_until')) {
    if (value === 0) return '0';
    return new Date(value).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'medium' });
  }
  return String(value);
}

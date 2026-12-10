/**
 * Просмотр базы данных (только чтение) для экрана «База данных».
 * Те же правила, что в repo.ts: параметризованные запросы и фильтр по user_id —
 * пользователь видит только свои строки, даже в режиме просмотра БД.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

export const TABLES = ['users', 'characters', 'items', 'campaigns', 'messages', 'audit_log'] as const;
export type TableName = (typeof TABLES)[number];

export interface TableMeta {
  icon: string;
  title: string;
  about: string;
  /** Главное поле строки — заголовок карточки. */
  titleColumn: string;
  /** Поля, которые видны в свёрнутой карточке. */
  summary: string[];
  /** Экран приложения, где эту запись можно открыть. */
  open?: (row: Record<string, unknown>) => string;
  empty: { text: string; action?: { title: string; href: string } };
}

export const TABLE_INFO: Record<TableName, TableMeta> = {
  users: {
    icon: '👤', title: 'Пользователи', titleColumn: 'username',
    about: 'Аккаунт. Пароль не хранится — только хэш PBKDF2 и соль.',
    summary: ['password_hash', 'password_iter', 'failed_attempts'],
    empty: { text: 'Нет записей.' },
  },
  characters: {
    icon: '🧙', title: 'Герои', titleColumn: 'name',
    about: 'Герои: характеристики, здоровье, опыт и уровень.',
    summary: ['race_id', 'class_id', 'level', 'hp', 'max_hp', 'xp'],
    open: (r) => `/hero/${r.id}`,
    empty: { text: 'Героев пока нет. Создайте героя — он сразу появится здесь.', action: { title: 'Создать героя', href: '/hero/new' } },
  },
  items: {
    icon: '🎒', title: 'Предметы', titleColumn: 'name',
    about: 'Инвентарь. Каждый предмет принадлежит герою (character_id).',
    summary: ['hero', 'qty'],
    open: (r) => `/hero/${r.character_id}`,
    empty: { text: 'Предметы появляются вместе с героем (стартовое снаряжение).', action: { title: 'Создать героя', href: '/hero/new' } },
  },
  campaigns: {
    icon: '🗺️', title: 'Приключения', titleColumn: 'title',
    about: 'Приключения: герой, мир и краткая память мастера (summary).',
    summary: ['status', 'turns', 'setting'],
    open: (r) => `/play/${r.id}`,
    empty: { text: 'Приключений пока нет.', action: { title: 'Новое приключение', href: '/campaign/new' } },
  },
  messages: {
    icon: '💬', title: 'Сообщения', titleColumn: 'content',
    about: 'Ходы игры: реплики мастера, действия игрока и броски кубика.',
    summary: ['role', 'campaign_id'],
    open: (r) => `/play/${r.campaign_id}`,
    empty: { text: 'Сообщения появятся, когда вы начнёте приключение.', action: { title: 'Новое приключение', href: '/campaign/new' } },
  },
  audit_log: {
    icon: '📜', title: 'Журнал', titleColumn: 'event',
    about: 'Журнал безопасности: входы, ошибки пароля, бэкапы.',
    summary: ['details', 'created_at'],
    empty: { text: 'Событий пока нет.' },
  },
};

/** Связи между таблицами для схемы на экране (родитель → дочерние). */
export const RELATIONS: { from: TableName; to: TableName; via: string }[] = [
  { from: 'users', to: 'characters', via: 'user_id' },
  { from: 'characters', to: 'items', via: 'character_id' },
  { from: 'users', to: 'campaigns', via: 'user_id' },
  { from: 'campaigns', to: 'messages', via: 'campaign_id' },
  { from: 'users', to: 'audit_log', via: 'user_id' },
];

/** Подписи колонок по-русски (в скобках остаётся настоящее имя). */
export const COLUMN_LABELS: Record<string, string> = {
  id: 'ID', user_id: 'пользователь', username: 'логин', password_hash: 'хэш пароля', password_salt: 'соль',
  password_iter: 'итераций PBKDF2', failed_attempts: 'неудачных входов', locked_until: 'блокировка до',
  created_at: 'создано', updated_at: 'изменено', name: 'имя', race_id: 'раса', class_id: 'класс', level: 'уровень',
  xp: 'опыт', hp: 'HP', max_hp: 'макс. HP', str: 'СИЛ', dex: 'ЛОВ', con: 'ТЕЛ', int: 'ИНТ', wis: 'МДР', cha: 'ХАР',
  character_id: 'герой', hero: 'герой', qty: 'кол-во', title: 'название', setting: 'мир', status: 'статус',
  turns: 'ходов', summary: 'память мастера', campaign_id: 'приключение', role: 'роль', content: 'текст',
  event: 'событие', details: 'подробности',
};

/** Колонка-ссылка → таблица, на которую она указывает (для переходов по связям). */
export const LINKS: Record<string, TableName> = {
  user_id: 'users', character_id: 'characters', campaign_id: 'campaigns',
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

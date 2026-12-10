import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  COLUMN_LABELS, LINKS, TABLE_INFO, formatCell, inspectOverview, inspectTable,
  type DbOverview, type TableName, type TableView,
} from '../db/inspect';
import { useSession } from '../services/AuthContext';
import { Button, Card, FormError, Loading, Muted, Screen, Spacer } from '../ui/components';
import { colors, fonts, radius, space } from '../ui/theme';
import { useLoad } from '../ui/useLoad';

/**
 * Экран «База данных»: схема связей, данные, структура и SQL таблиц SQLite.
 * Только чтение; каждая выборка ограничена user_id текущего пользователя.
 */

type Tab = 'data' | 'schema' | 'sql';
const TABS: { value: Tab; label: string }[] = [
  { value: 'data', label: '📋 Данные' },
  { value: 'schema', label: '🧱 Структура' },
  { value: 'sql', label: '⌨️ SQL' },
];

const ROLE: Record<string, { text: string; color: string }> = {
  dm: { text: 'мастер', color: colors.purpleDark },
  player: { text: 'игрок', color: '#2B4A66' },
  roll: { text: 'бросок', color: colors.goldDark },
  system: { text: 'система', color: colors.border },
};
const STATUS: Record<string, { text: string; color: string }> = {
  active: { text: 'идёт', color: '#2D5A3A' },
  dead: { text: 'герой погиб', color: '#6A2A31' },
  finished: { text: 'завершено', color: colors.purpleDark },
};

export default function DatabaseScreen() {
  const db = useSQLiteContext();
  const { userId } = useSession();
  const [table, setTable] = useState<TableName>('characters');
  const [tab, setTab] = useState<Tab>('data');
  const [focusId, setFocusId] = useState<number | null>(null);

  const overview = useLoad(useCallback(() => inspectOverview(db, userId), [db, userId]));
  const view = useLoad(useCallback(() => inspectTable(db, userId, table), [db, userId, table]));

  const select = (t: TableName, id: number | null = null) => {
    setTable(t);
    setFocusId(id);
    setTab('data');
  };
  const refresh = () => {
    void overview.reload();
    void view.reload();
  };

  const meta = TABLE_INFO[table];
  const ready = view.data && view.data.name === table ? view.data : null;

  return (
    <Screen>
      <Muted>
        Локальная база SQLite: на сайте — в хранилище браузера, на телефоне — в памяти приложения.
        Показаны только ваши записи, режим только для чтения.
      </Muted>
      <Spacer h={space.md} />

      <SchemaMap overview={overview.data} selected={table} onSelect={(t) => select(t)} />
      {overview.data ? <StatusPills o={overview.data} /> : null}

      <Spacer h={space.lg} />
      <View style={styles.tableHeader}>
        <Text style={styles.tableIcon}>{meta.icon}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.tableTitle}>
            {meta.title} <Text style={styles.tableSql}>{table}</Text>
          </Text>
          <Muted style={styles.small}>{meta.about}</Muted>
        </View>
        <Pressable onPress={refresh} accessibilityRole="button" accessibilityLabel="Обновить" style={styles.iconBtn}>
          <Text style={styles.iconBtnText}>⟳</Text>
        </Pressable>
      </View>

      <Spacer h={space.md} />
      <Segmented value={tab} onChange={setTab} />
      <Spacer h={space.md} />

      <FormError message={view.error} />
      {!ready ? (
        <View style={{ height: 160 }}>
          <Loading />
        </View>
      ) : tab === 'data' ? (
        <DataTab key={table} v={ready} focusId={focusId} clearFocus={() => setFocusId(null)} onLink={select} />
      ) : tab === 'schema' ? (
        <SchemaTab v={ready} onLink={(t) => select(t)} />
      ) : (
        <SqlTab v={ready} />
      )}
    </Screen>
  );
}

// ---------- Схема связей ----------

function SchemaMap({ overview, selected, onSelect }: { overview: DbOverview | null; selected: TableName; onSelect: (t: TableName) => void }) {
  const { width } = useWindowDimensions();
  const compact = width < 600;
  const node = (t: TableName) => (
    <Node key={t} t={t} count={overview?.counts[t]} active={selected === t} compact={compact} onPress={() => onSelect(t)} />
  );
  // Дерево: users — корень, от него ветки к дочерним таблицам.
  const branches: [string, TableName, TableName | null][] = [
    ['├', 'characters', 'items'],
    ['├', 'campaigns', 'messages'],
    ['└', 'audit_log', null],
  ];
  return (
    <Card style={styles.map}>
      <Text style={styles.mapTitle}>Схема базы · нажмите на таблицу</Text>
      <View style={styles.mapRow}>{node('users')}</View>
      {branches.map(([glyph, a, b]) => (
        <View key={a} style={[styles.mapRow, styles.mapIndent]}>
          <Text style={styles.branch}>{glyph}</Text>
          {node(a)}
          {b ? (
            <>
              <Arrow />
              {node(b)}
            </>
          ) : null}
        </View>
      ))}
      <Muted style={[styles.small, { marginTop: space.sm }]}>
        → связь «один ко многим». Удаление родителя удаляет и дочерние записи (ON DELETE CASCADE).
      </Muted>
    </Card>
  );
}

function Node({
  t, count, active, compact, onPress,
}: { t: TableName; count?: number; active: boolean; compact: boolean; onPress: () => void }) {
  const m = TABLE_INFO[t];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${m.title}, ${t}`}
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [styles.node, compact && styles.nodeCompact, active && styles.nodeActive, pressed && { opacity: 0.8 }]}
    >
      <Text style={[styles.nodeIcon, compact && { fontSize: 15 }]}>{m.icon}</Text>
      {compact ? (
        <Text style={[styles.nodeTitle, active && { color: colors.gold }]}>
          {m.title}
          {count !== undefined ? <Text style={styles.nodeCount}> {count}</Text> : null}
        </Text>
      ) : (
        <View>
          <Text style={[styles.nodeTitle, active && { color: colors.gold }]}>{m.title}</Text>
          <Text style={styles.nodeSql}>
            {t}
            {count !== undefined ? ` · ${count}` : ''}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const Arrow = () => <Text style={styles.arrow}>→</Text>;

function StatusPills({ o }: { o: DbOverview }) {
  return (
    <View style={styles.pills}>
      <Pill text={`версия схемы ${o.version}`} hint="PRAGMA user_version — номер миграции" />
      <Pill text={`внешние ключи ${o.foreignKeys ? 'ON' : 'OFF'}`} ok={o.foreignKeys} hint="PRAGMA foreign_keys" />
      <Pill text={`журнал ${o.journalMode.toUpperCase()}`} hint="PRAGMA journal_mode" />
      <Pill text="только запросы с ?" ok hint="защита от SQL-инъекций" />
    </View>
  );
}

const Pill = ({ text, ok, hint }: { text: string; ok?: boolean; hint?: string }) => (
  <View style={[styles.pill, ok && styles.pillOk]} accessibilityHint={hint}>
    <Text style={[styles.pillText, ok && { color: colors.success }]}>{text}</Text>
  </View>
);

function Segmented({ value, onChange }: { value: Tab; onChange: (t: Tab) => void }) {
  return (
    <View style={styles.segment} accessibilityRole="tablist">
      {TABS.map((t) => {
        const active = t.value === value;
        return (
          <Pressable
            key={t.value}
            onPress={() => onChange(t.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.segBtn, active && styles.segBtnActive]}
          >
            <Text style={[styles.segText, active && styles.segTextActive]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------- Данные ----------

function DataTab({
  v, focusId, clearFocus, onLink,
}: {
  v: TableView;
  focusId: number | null;
  clearFocus: () => void;
  onLink: (t: TableName, id: number) => void;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    let r = v.rows;
    if (focusId !== null) r = r.filter((row) => row.id === focusId);
    const q = query.trim().toLowerCase();
    if (q) r = r.filter((row) => v.columns.some((c) => formatCell(c, row[c]).toLowerCase().includes(q)));
    return r;
  }, [v, focusId, query]);

  const meta = TABLE_INFO[v.name];

  if (v.rows.length === 0) {
    return (
      <Card style={styles.emptyCard}>
        <Text style={styles.emptyIcon}>{meta.icon}</Text>
        <Text style={styles.emptyTitle}>Таблица пустая</Text>
        <Muted style={{ textAlign: 'center' }}>{meta.empty.text}</Muted>
        {meta.empty.action ? (
          <>
            <Spacer h={space.md} />
            <Button small title={meta.empty.action.title} icon="✨" onPress={() => router.push(meta.empty.action!.href as never)} />
          </>
        ) : null}
      </Card>
    );
  }

  return (
    <>
      <View style={styles.searchRow}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={`Поиск в «${meta.title}»`}
          placeholderTextColor={colors.textMuted}
          style={styles.search}
          maxLength={60}
          accessibilityLabel="Поиск по строкам"
        />
        {query ? (
          <Text style={styles.clear} onPress={() => setQuery('')} accessibilityRole="button">
            ✕
          </Text>
        ) : null}
      </View>
      <View style={styles.metaRow}>
        <Muted style={styles.small}>
          Показано {rows.length} из {v.total}
          {v.total > v.rows.length ? ` (загружены последние ${v.rows.length})` : ''}
        </Muted>
        {focusId !== null ? (
          <Pressable onPress={clearFocus} style={styles.focusChip} accessibilityRole="button">
            <Text style={styles.focusText}>Только #{focusId} · показать все ✕</Text>
          </Pressable>
        ) : null}
      </View>

      {rows.length === 0 ? (
        <Card>
          <Muted>Ничего не найдено.</Muted>
        </Card>
      ) : wide ? (
        <Grid v={v} rows={rows} onLink={onLink} />
      ) : (
        rows.map((r) => <RowCard key={String(r.id)} v={v} row={r} onLink={onLink} />)
      )}
    </>
  );
}

function Value({ column, value, onLink }: { column: string; value: unknown; onLink: (t: TableName, id: number) => void }) {
  if (value === null || value === undefined) return <Text style={[styles.mono, styles.null]}>NULL</Text>;
  if (column === 'role' && typeof value === 'string' && ROLE[value]) return <Tag {...ROLE[value]} raw={value} />;
  if (column === 'status' && typeof value === 'string' && STATUS[value]) return <Tag {...STATUS[value]} raw={value} />;
  const link = LINKS[column];
  if (link && typeof value === 'number') {
    return (
      <Text style={[styles.mono, styles.link]} onPress={() => onLink(link, value)} accessibilityRole="link">
        {TABLE_INFO[link].icon} #{value} →
      </Text>
    );
  }
  return (
    <Text style={[styles.mono, typeof value === 'number' && styles.num]} selectable>
      {formatCell(column, value)}
    </Text>
  );
}

const Tag = ({ text, color, raw }: { text: string; color: string; raw: string }) => (
  <View style={[styles.tag, { backgroundColor: color }]}>
    <Text style={styles.tagText}>
      {text} <Text style={styles.tagRaw}>{raw}</Text>
    </Text>
  </View>
);

const label = (c: string) => COLUMN_LABELS[c] ?? c;

function RowCard({ v, row, onLink }: { v: TableView; row: Record<string, unknown>; onLink: (t: TableName, id: number) => void }) {
  const [open, setOpen] = useState(false);
  const meta = TABLE_INFO[v.name];
  const title = formatCell(meta.titleColumn, row[meta.titleColumn]);
  const summary = meta.summary.filter((c) => v.columns.includes(c));
  const href = meta.open?.(row);

  return (
    <Card onPress={() => setOpen((o) => !o)} style={[styles.rowCard, open && styles.rowCardOpen]}>
      <View style={styles.rowHead}>
        <Text style={styles.rowId}>#{String(row.id)}</Text>
        <Text style={styles.rowTitle} numberOfLines={open ? undefined : 2}>
          {title}
        </Text>
        <Text style={styles.chevron}>{open ? '▴' : '▾'}</Text>
      </View>
      {!open ? (
        <View style={styles.summary}>
          {summary.map((c) => (
            <View key={c} style={styles.sumItem}>
              <Text style={styles.sumLabel}>{label(c)}</Text>
              <Value column={c} value={row[c]} onLink={onLink} />
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.fields}>
          {v.columns.map((c) => (
            <View key={c} style={styles.field}>
              <Text style={styles.fieldLabel}>
                {label(c)} <Text style={styles.fieldRaw}>{c}</Text>
              </Text>
              <View style={styles.fieldValue}>
                <Value column={c} value={row[c]} onLink={onLink} />
              </View>
            </View>
          ))}
          {href ? (
            <>
              <Spacer h={space.sm} />
              <Button small variant="secondary" title="Открыть в приложении" icon="↗" onPress={() => router.push(href as never)} />
            </>
          ) : null}
        </View>
      )}
    </Card>
  );
}

function Grid({ v, rows, onLink }: { v: TableView; rows: Record<string, unknown>[]; onLink: (t: TableName, id: number) => void }) {
  const widths = useMemo(() => {
    const w: Record<string, number> = {};
    for (const c of v.columns) {
      const longest = Math.max(label(c).length, c.length, ...v.rows.map((r) => formatCell(c, r[c]).length));
      w[c] = Math.min(300, Math.max(64, longest * 7.6 + 24));
    }
    return w;
  }, [v]);

  return (
    <View style={styles.tableWrap}>
      <ScrollView horizontal>
        <View>
          <View style={[styles.tr, styles.thRow]}>
            {v.columns.map((c) => (
              <View key={c} style={[styles.th, { width: widths[c] }]}>
                <Text style={styles.thLabel} numberOfLines={1}>
                  {label(c)}
                </Text>
                <Text style={styles.thRaw} numberOfLines={1}>
                  {c}
                </Text>
              </View>
            ))}
          </View>
          {rows.map((r, i) => (
            <View key={String(r.id)} style={[styles.tr, i % 2 === 1 && styles.trAlt]}>
              {v.columns.map((c) => (
                <View key={c} style={[styles.td, { width: widths[c] }]}>
                  <Value column={c} value={r[c]} onLink={onLink} />
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

// ---------- Структура и SQL ----------

function SchemaTab({ v, onLink }: { v: TableView; onLink: (t: TableName) => void }) {
  const fkByColumn = new Map(v.foreignKeys.map((f) => [f.from, f]));
  return (
    <>
      <View style={styles.legend}>
        <Text style={styles.legendItem}>🔑 первичный ключ</Text>
        <Text style={styles.legendItem}>🔗 внешний ключ</Text>
        <Text style={styles.legendItem}>• NOT NULL — обязательное</Text>
      </View>
      <Card style={{ padding: 0 }}>
        {v.schema.map((c, i) => {
          const fk = fkByColumn.get(c.name);
          return (
            <View key={c.name} style={[styles.schemaRow, i > 0 && styles.schemaBorder]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.colName}>
                  {c.pk ? '🔑 ' : fk ? '🔗 ' : ''}
                  {c.name}
                  <Text style={styles.colLabel}>  {label(c.name)}</Text>
                </Text>
                <View style={styles.colTags}>
                  <Text style={styles.typeTag}>{c.type}</Text>
                  {c.notnull ? <Text style={styles.typeTag}>NOT NULL</Text> : null}
                  {c.dflt_value !== null ? <Text style={styles.typeTag}>DEFAULT {c.dflt_value}</Text> : null}
                  {fk ? (
                    <Text
                      style={[styles.typeTag, styles.fkTag]}
                      onPress={() => TABLE_INFO[fk.table as TableName] && onLink(fk.table as TableName)}
                    >
                      → {fk.table}.{fk.to} · ON DELETE {fk.on_delete}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>
          );
        })}
      </Card>
    </>
  );
}

function SqlTab({ v }: { v: TableView }) {
  return (
    <>
      <Text style={styles.blockTitle}>Запрос, которым экран читает строки</Text>
      <Code text={v.sql} />
      <Muted style={styles.small}>
        «?» — параметр: SQLite получает ваш user_id отдельно от текста запроса, поэтому SQL-инъекция невозможна.
      </Muted>
      <Spacer h={space.lg} />
      <Text style={styles.blockTitle}>Как таблица создана (миграция v1)</Text>
      <Code text={v.createSql} />
    </>
  );
}

const Code = ({ text }: { text: string }) => (
  <ScrollView horizontal style={styles.code}>
    <Text style={styles.codeText} selectable>
      {text}
    </Text>
  </ScrollView>
);

const styles = StyleSheet.create({
  small: { fontSize: 12 },
  mono: { fontFamily: fonts.mono, fontSize: 12, color: colors.text },
  num: { color: colors.info },
  null: { color: colors.textMuted, fontStyle: 'italic' },
  link: { color: colors.gold, textDecorationLine: 'underline' },

  map: { paddingVertical: space.md },
  mapTitle: { color: colors.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginBottom: space.sm },
  mapRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginBottom: space.xs },
  mapIndent: { paddingLeft: space.sm },
  branch: { color: colors.goldDark, fontSize: 18, marginRight: 2, fontFamily: fonts.mono },
  arrow: { color: colors.goldDark, fontSize: 16, marginHorizontal: 2 },
  node: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt,
  },
  nodeCompact: { paddingHorizontal: 8, paddingVertical: 5, gap: 4 },
  nodeCount: { color: colors.textMuted, fontFamily: fonts.mono, fontSize: 11, fontWeight: '400' },
  nodeActive: { borderColor: colors.gold, backgroundColor: colors.purpleDark },
  nodeIcon: { fontSize: 18 },
  nodeTitle: { color: colors.text, fontSize: 13, fontWeight: '700' },
  nodeSql: { color: colors.textMuted, fontSize: 11, fontFamily: fonts.mono },

  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.sm },
  pill: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill,
    paddingHorizontal: space.sm, paddingVertical: 3, backgroundColor: colors.surface,
  },
  pillOk: { borderColor: colors.success },
  pillText: { color: colors.textMuted, fontSize: 12, fontFamily: fonts.mono },

  tableHeader: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tableIcon: { fontSize: 32 },
  tableTitle: { color: colors.text, fontSize: 22, fontWeight: '700', fontFamily: fonts.serif },
  tableSql: { color: colors.textMuted, fontSize: 14, fontFamily: fonts.mono, fontWeight: '400' },
  iconBtn: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  iconBtnText: { color: colors.gold, fontSize: 20 },

  segment: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.md, padding: 3, borderWidth: 1, borderColor: colors.border },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: radius.sm, alignItems: 'center' },
  segBtnActive: { backgroundColor: colors.purpleDark },
  segText: { color: colors.textMuted, fontWeight: '600', fontSize: 13 },
  segTextActive: { color: colors.text },

  searchRow: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.md,
  },
  searchIcon: { fontSize: 14, marginRight: space.sm },
  search: { flex: 1, color: colors.text, paddingVertical: 10, fontSize: 14 },
  clear: { color: colors.textMuted, fontSize: 16, paddingLeft: space.sm },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm, marginVertical: space.sm },
  focusChip: { backgroundColor: colors.purpleDark, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 4 },
  focusText: { color: colors.text, fontSize: 12, fontWeight: '600' },

  emptyCard: { alignItems: 'center', paddingVertical: space.xl },
  emptyIcon: { fontSize: 40, marginBottom: space.sm },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '700', marginBottom: space.xs },

  rowCard: { marginBottom: space.sm },
  rowCardOpen: { borderColor: colors.goldDark },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  rowId: { color: colors.textMuted, fontFamily: fonts.mono, fontSize: 12, marginTop: 3 },
  rowTitle: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '700' },
  chevron: { color: colors.textMuted, fontSize: 14 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.sm },
  sumItem: { gap: 2 },
  sumLabel: { color: colors.textMuted, fontSize: 11 },
  fields: { marginTop: space.sm },
  field: { paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border },
  fieldLabel: { color: colors.textMuted, fontSize: 12 },
  fieldRaw: { fontFamily: fonts.mono, fontSize: 11, color: colors.border },
  fieldValue: { marginTop: 2, alignItems: 'flex-start' },

  tag: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' },
  tagText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  tagRaw: { color: colors.textMuted, fontFamily: fonts.mono, fontSize: 10, fontWeight: '400' },

  tableWrap: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface },
  tr: { flexDirection: 'row' },
  thRow: { backgroundColor: colors.surfaceAlt, borderBottomWidth: 1, borderBottomColor: colors.border },
  trAlt: { backgroundColor: colors.dmBubble },
  th: { paddingHorizontal: 12, paddingVertical: 8 },
  thLabel: { color: colors.gold, fontSize: 12, fontWeight: '700' },
  thRaw: { color: colors.textMuted, fontFamily: fonts.mono, fontSize: 10 },
  td: { paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center' },

  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginBottom: space.sm },
  legendItem: { color: colors.textMuted, fontSize: 12 },
  schemaRow: { paddingHorizontal: space.md, paddingVertical: 10, flexDirection: 'row' },
  schemaBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  colName: { color: colors.text, fontFamily: fonts.mono, fontSize: 13, fontWeight: '700' },
  colLabel: { color: colors.textMuted, fontFamily: undefined, fontSize: 12, fontWeight: '400' },
  colTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  typeTag: {
    color: colors.textMuted, fontFamily: fonts.mono, fontSize: 11, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden',
  },
  fkTag: { color: colors.gold, borderColor: colors.goldDark },

  blockTitle: { color: colors.gold, fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginBottom: space.sm },
  code: { backgroundColor: '#0B0810', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, marginBottom: space.xs },
  codeText: { color: colors.text, fontFamily: fonts.mono, fontSize: 12, lineHeight: 18 },
});

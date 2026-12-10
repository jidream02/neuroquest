import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import {
  TABLES, TABLE_INFO, formatCell, inspectOverview, inspectTable,
  type TableName, type TableView,
} from '../db/inspect';
import { useSession } from '../services/AuthContext';
import { Card, ChipGroup, FormError, Loading, Muted, Screen, SectionTitle, Spacer } from '../ui/components';
import { colors, fonts, radius, space } from '../ui/theme';
import { useLoad } from '../ui/useLoad';

/** Экран «База данных»: схема и содержимое таблиц SQLite текущего пользователя (только чтение). */
export default function DatabaseScreen() {
  const db = useSQLiteContext();
  const { userId } = useSession();
  const [table, setTable] = useState<TableName>('characters');
  const [showCreate, setShowCreate] = useState(false);

  const overview = useLoad(useCallback(() => inspectOverview(db, userId), [db, userId]));
  const view = useLoad(useCallback(() => inspectTable(db, userId, table), [db, userId, table]));

  const options = useMemo(
    () =>
      TABLES.map((t) => ({
        value: t,
        label: `${TABLE_INFO[t].label}${overview.data ? ` · ${overview.data.counts[t]}` : ''}`,
      })),
    [overview.data],
  );

  const o = overview.data;

  return (
    <Screen>
      <Muted>
        SQLite на этом устройстве (на сайте — в хранилище браузера). Показаны только ваши строки: каждый запрос
        ограничен вашим user_id. Режим только для чтения.
      </Muted>
      <Spacer h={space.sm} />
      {o ? (
        <View style={styles.pills}>
          <Pill text={`версия схемы ${o.version}`} />
          <Pill text={`foreign_keys ${o.foreignKeys ? 'ON' : 'OFF'}`} ok={o.foreignKeys} />
          <Pill text={`journal ${o.journalMode.toUpperCase()}`} />
          <Pill text="запросы с ?" ok />
        </View>
      ) : null}

      <SectionTitle>Таблицы</SectionTitle>
      <ChipGroup options={options} value={table} onChange={(t) => { setTable(t); setShowCreate(false); }} />
      <Spacer h={space.sm} />
      <Muted>{TABLE_INFO[table].about}</Muted>

      <FormError message={view.error} />
      {!view.data || view.data.name !== table ? (
        <View style={{ height: 160 }}>
          <Loading />
        </View>
      ) : (
        <TableBlock v={view.data} showCreate={showCreate} toggleCreate={() => setShowCreate((s) => !s)} />
      )}
    </Screen>
  );
}

function TableBlock({ v, showCreate, toggleCreate }: { v: TableView; showCreate: boolean; toggleCreate: () => void }) {
  const widths = useMemo(() => {
    const w: Record<string, number> = {};
    for (const c of v.columns) {
      const longest = Math.max(c.length, ...v.rows.map((r) => formatCell(c, r[c]).length));
      w[c] = Math.min(280, Math.max(56, longest * 7.6 + 20));
    }
    return w;
  }, [v]);

  const fkByColumn = new Map(v.foreignKeys.map((f) => [f.from, f]));

  return (
    <>
      <SectionTitle>
        Данные · {v.rows.length}
        {v.total > v.rows.length ? ` из ${v.total}` : ''}
      </SectionTitle>
      {v.rows.length === 0 ? (
        <Card>
          <Muted>В таблице пока нет ваших записей.</Muted>
        </Card>
      ) : (
        <View style={styles.tableWrap}>
          <ScrollView horizontal>
            <View>
              <View style={[styles.tr, styles.thRow]}>
                {v.columns.map((c) => (
                  <Text key={c} style={[styles.th, { width: widths[c] }]} numberOfLines={1}>
                    {c}
                  </Text>
                ))}
              </View>
              {v.rows.map((r, i) => (
                <View key={i} style={[styles.tr, i % 2 === 1 && styles.trAlt]}>
                  {v.columns.map((c) => {
                    const val = r[c];
                    return (
                      <Text
                        key={c}
                        style={[styles.td, { width: widths[c] }, val === null && styles.null, typeof val === 'number' && styles.num]}
                        numberOfLines={3}
                      >
                        {formatCell(c, val)}
                      </Text>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      )}

      <SectionTitle>SQL-запрос</SectionTitle>
      <Code text={v.sql} />
      <Muted style={styles.small}>Вместо ? подставляется ваш user_id — параметр, а не склейка строк.</Muted>

      <SectionTitle>Структура</SectionTitle>
      <Card style={{ padding: 0 }}>
        {v.schema.map((c, i) => {
          const fk = fkByColumn.get(c.name);
          return (
            <View key={c.name} style={[styles.schemaRow, i > 0 && styles.schemaBorder]}>
              <Text style={styles.colName}>
                {c.pk ? '🔑 ' : fk ? '🔗 ' : ''}
                {c.name}
              </Text>
              <Text style={styles.colType}>
                {c.type}
                {c.notnull ? ' · NOT NULL' : ''}
                {c.dflt_value !== null ? ` · DEFAULT ${c.dflt_value}` : ''}
                {fk ? ` · → ${fk.table}.${fk.to} (ON DELETE ${fk.on_delete})` : ''}
              </Text>
            </View>
          );
        })}
      </Card>
      <Spacer h={space.sm} />
      <Text style={styles.link} onPress={toggleCreate}>
        {showCreate ? '▾ Скрыть CREATE TABLE' : '▸ Показать CREATE TABLE'}
      </Text>
      {showCreate ? <Code text={v.createSql} /> : null}
    </>
  );
}

const Pill = ({ text, ok }: { text: string; ok?: boolean }) => (
  <View style={[styles.pill, ok && styles.pillOk]}>
    <Text style={[styles.pillText, ok && { color: colors.success }]}>{text}</Text>
  </View>
);

const Code = ({ text }: { text: string }) => (
  <ScrollView horizontal style={styles.code}>
    <Text style={styles.codeText} selectable>
      {text}
    </Text>
  </ScrollView>
);

const styles = StyleSheet.create({
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  pill: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill,
    paddingHorizontal: space.sm, paddingVertical: 3, backgroundColor: colors.surface,
  },
  pillOk: { borderColor: colors.success },
  pillText: { color: colors.textMuted, fontSize: 12, fontFamily: fonts.mono },
  tableWrap: {
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface,
  },
  tr: { flexDirection: 'row' },
  thRow: { backgroundColor: colors.surfaceAlt, borderBottomWidth: 1, borderBottomColor: colors.border },
  trAlt: { backgroundColor: colors.dmBubble },
  th: { color: colors.gold, fontFamily: fonts.mono, fontSize: 12, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 8 },
  td: { color: colors.text, fontFamily: fonts.mono, fontSize: 12, paddingHorizontal: 10, paddingVertical: 7 },
  num: { color: colors.info },
  null: { color: colors.textMuted, fontStyle: 'italic' },
  code: { backgroundColor: '#0B0810', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md },
  codeText: { color: colors.text, fontFamily: fonts.mono, fontSize: 12, lineHeight: 18 },
  small: { fontSize: 12, marginTop: space.xs },
  schemaRow: { paddingHorizontal: space.md, paddingVertical: space.sm },
  schemaBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  colName: { color: colors.text, fontFamily: fonts.mono, fontSize: 13, fontWeight: '700' },
  colType: { color: colors.textMuted, fontFamily: fonts.mono, fontSize: 12, marginTop: 2 },
  link: { color: colors.gold, fontWeight: '600', paddingVertical: space.xs },
});

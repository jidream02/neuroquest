import React, { useCallback } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { formatCell } from '../db/inspect';
import { FormError, Loading, Muted } from '../ui/components';
import { colors, fonts, radius, space } from '../ui/theme';
import { useLoad } from '../ui/useLoad';

/**
 * Простая таблица аккаунтов (users) на этом устройстве — для демонстрации:
 * видно, что пароль не хранится, хранится только хэш PBKDF2 и соль. Только чтение.
 */
const COLS: [string, string, number][] = [
  ['id', 'ID', 50],
  ['username', 'Логин', 140],
  ['password', 'Пароль', 130],
  ['password_hash', 'Хэш пароля (PBKDF2-SHA256)', 330],
  ['password_salt', 'Соль', 200],
  ['password_iter', 'Итераций', 90],
  ['failed_attempts', 'Ошибок входа', 110],
  ['locked_until', 'Заблокирован до', 170],
  ['created_at', 'Создан', 170],
];

type Row = Record<string, string | number>;

export default function UsersScreen() {
  const db = useSQLiteContext();
  const { data, error } = useLoad(
    useCallback(
      () =>
        db.getAllAsync<Row>(
          'SELECT id, username, password_hash, password_salt, password_iter, failed_attempts, locked_until, created_at FROM users ORDER BY id',
        ),
      [db],
    ),
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: space.lg }}>
      <Muted>
        Таблица users в базе этого браузера/телефона. Пароль в открытом виде не хранится — только хэш и соль,
        из них пароль восстановить нельзя.
      </Muted>
      <FormError message={error} />
      {!data ? (
        <Loading />
      ) : (
        <View style={styles.wrap}>
          <ScrollView horizontal>
            <View>
              <View style={[styles.tr, styles.head]}>
                {COLS.map(([k, title, w]) => (
                  <Text key={k} style={[styles.th, { width: w }]}>
                    {title}
                  </Text>
                ))}
              </View>
              {data.map((r, i) => (
                <View key={String(r.id)} style={[styles.tr, i % 2 === 1 && styles.alt]}>
                  {COLS.map(([k, , w]) => (
                    <Text
                      key={k}
                      style={[styles.td, { width: w }, k === 'password' && styles.muted, typeof r[k] === 'number' && styles.num]}
                      numberOfLines={2}
                      selectable
                    >
                      {k === 'password' ? 'не хранится' : formatCell(k, r[k])}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      )}
      <Muted style={{ marginTop: space.sm, fontSize: 12 }}>Аккаунтов: {data?.length ?? '…'}</Muted>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-start', maxWidth: '100%', marginTop: space.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface },
  tr: { flexDirection: 'row' },
  head: { backgroundColor: colors.surfaceAlt, borderBottomWidth: 1, borderBottomColor: colors.border },
  alt: { backgroundColor: colors.dmBubble },
  th: { color: colors.gold, fontWeight: '700', fontSize: 13, paddingHorizontal: 12, paddingVertical: 10 },
  td: { color: colors.text, fontFamily: fonts.mono, fontSize: 12, paddingHorizontal: 12, paddingVertical: 10 },
  num: { color: colors.info },
  muted: { color: colors.textMuted, fontStyle: 'italic' },
});

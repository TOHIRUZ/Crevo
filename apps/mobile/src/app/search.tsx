import { t } from '../lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { VideoCard } from '../components/VideoCard';
import { ErrorBox, Loading, Message } from '../components/ui';
import { errorText, type FeedItem } from '../lib/api';
import { useColors } from '../lib/theme';
import { usePaged } from '../lib/usePaged';

/** Поиск по названиям публикаций и именам авторов. */
export default function SearchScreen() {
  const c = useColors();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const list = usePaged<FeedItem>(
    q ? `/explore?q=${encodeURIComponent(q)}` : null,
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: t('Поиск') }} />
      <View
        style={[
          styles.field,
          { backgroundColor: c.surfaceAlt, borderColor: c.line },
        ]}
      >
        <Ionicons name="search" size={18} color={c.muted} />
        <TextInput
          style={[styles.input, { color: c.text }]}
          value={text}
          onChangeText={setText}
          placeholder={t('Видео, посты и авторы')}
          placeholderTextColor={c.muted}
          returnKeyType="search"
          autoFocus
          onSubmitEditing={() => setQ(text.trim())}
        />
      </View>
      {!q ? (
        <Message
          title={t('Что посмотрим?')}
          text={t('Введите название или имя автора.')}
        />
      ) : list.items === null && !list.error ? (
        <Loading />
      ) : (
        <FlatList
          data={list.items ?? []}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => <VideoCard post={item} layout="row" />}
          onEndReached={list.loadMore}
          ListHeaderComponent={
            list.error ? <ErrorBox text={errorText(list.error)} /> : undefined
          }
          ListEmptyComponent={
            list.error ? undefined : (
              <Message
                title={t('Ничего не нашлось')}
                text={t('Попробуйте другие слова.')}
              />
            )
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 12,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
  },
  input: { flex: 1, fontSize: 16, height: '100%' },
});

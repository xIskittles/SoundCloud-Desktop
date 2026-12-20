# Supabase Two-Way Sync Setup (Desktop ↔ Android)

Эта папка содержит SQL-миграцию для мгновенной двусторонней синхронизации между десктопным клиентом (`desktop/`) и Android-приложением через бесплатный проект Supabase (PostgREST + Realtime WebSocket), независимо от задержек официального API SoundCloud.

## Что синхронизируется

- **Лайки** (`sync_likes`)
- **Плейлисты** (`sync_playlists`, включая переименование, порядок треков и удаление через tombstone `deleted = true`)
- **История прослушивания** (`sync_history`, детерминированный `entry_id = "${trackUrn}:${playSessionStartMs}"`)
- **Очередь воспроизведения** (`sync_queue`, окно до 300 треков, shuffle/repeat/индекс)
- **Текущая позиция воспроизведения** (`sync_playback`, трек, `position_ms`, `is_playing`, `playback_rate`)

## Быстрая настройка

1. Создайте бесплатный проект на [supabase.com](https://supabase.com).
2. Откройте **SQL Editor** в панели Supabase и выполните файл `supabase/migrations/001_sync_schema.sql`.
3. В разделе **Project Settings → API** скопируйте:
   - **Project URL** (`https://<project-ref>.supabase.co`)
   - **anon public** API key
4. Откройте в приложении **Настройки → Аккаунт → Облачная синхронизация**:
   - Вставьте **Supabase URL** и **Anon Key**.
   - На первом устройстве нажмите **Сгенерировать** (или введите свой длинный секретный **Sync Key**).
   - На втором устройстве (ПК / Android) введите те же **Supabase URL**, **Anon Key** и **Sync Key**, затем включите синхронизацию.

## Архитектура и безопасность (Broadcast + PostgREST RLS)

- **Realtime Broadcast (`realtime:sync:<sha256>`)**:
  - Для мгновенных пробуждений (<100 мс) устройства подписываются на приватный канал Supabase Realtime Broadcast с именем `realtime:sync:<sha256("${userUrn}:${syncKey}")>`.
  - Секретный `Sync Key` **не** передаётся в query-параметрах WebSocket URL (в URL передаётся только публичный `apikey`).
  - После успешного `upsert` в PostgREST устройство отправляет лёгкий `broadcast` (`event: 'sync_nudge'`), а получатели сразу забирают авторитетные строки из PostgREST с проверкой RLS.
- **PostgREST + PostgreSQL RLS**:
  - В базе хранится только SHA-256 хеш вашего `Sync Key` в таблице `sync_accounts`.
  - На всех пяти таблицах синхронизации включён Row Level Security (RLS), который проверяет заголовок `x-sync-key` при каждом HTTP-запросе (`nullif(current_setting('request.headers', true), '')::jsonb`).
  - Чужой `x-sync-key` или отсутствие ключа отклоняется на уровне PostgreSQL.
  - Смена (ротация) `Sync Key` поддерживается через `register_sync_account` при передаче предыдущего ключа в заголовке `x-sync-key`.

-- Per-user display preferences (theme and language), synced across devices.
-- null means "not chosen yet": the browser's own choice is kept until the user flips a switch.
alter table public.profiles
  add column if not exists pref_theme text check (pref_theme in ('light', 'dark')),
  add column if not exists pref_lang text check (pref_lang in ('en', 'ur'));

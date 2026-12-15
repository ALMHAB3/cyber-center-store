begin;

alter table public.profiles
  add column username text;

alter table public.profiles
  add constraint profiles_username_format_check
  check (username is null or username ~ '^[a-z0-9][a-z0-9_-]{2,31}$');

create unique index profiles_username_unique_idx
  on public.profiles (lower(username))
  where username is not null;

revoke update (username) on public.profiles from authenticated, anon;

notify pgrst, 'reload schema';
commit;

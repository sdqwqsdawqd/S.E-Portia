-- Редактор устава — любой пользователь, которого владелец завёл в Supabase (Authentication → Users → Add user).
-- Списка почт на сайте больше нет. ВАЖНО: самостоятельная регистрация должна быть выключена
-- (Authentication → Sign In / Providers → Allow new users to sign up = выкл), иначе редактором сможет стать любой.

-- Сохранение устава, история версий и загрузка картинок уже проверяют is_charter_editor() —
-- теперь это «вошёл в аккаунт».
create or replace function public.is_charter_editor()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select (select auth.uid()) is not null;
$$;

revoke all on function public.is_charter_editor() from public, anon;
grant execute on function public.is_charter_editor() to authenticated;

-- Список почт и выдача доступа с сайта больше не нужны.
drop function if exists public.add_charter_editor(text);
drop function if exists public.remove_charter_editor(text);
drop table if exists public.charter_editors;

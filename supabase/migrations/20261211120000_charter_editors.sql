-- Доступ к редактору для других людей: владелец (qloxzick@gmail.com) выдаёт и снимает доступ по почте.
-- Редактор может сохранять устав, загружать картинки и смотреть историю версий; выдавать доступ — только владелец.

create table if not exists public.charter_editors (
  email text primary key check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  added_at timestamptz not null default now()
);

alter table public.charter_editors enable row level security;
revoke all on public.charter_editors from anon, authenticated;
grant select on public.charter_editors to authenticated;

create or replace function public.is_charter_owner()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select lower(coalesce((select auth.jwt()) ->> 'email', '')) = 'qloxzick@gmail.com';
$$;

create or replace function public.is_charter_editor()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_charter_owner()
    or exists (
      select 1 from public.charter_editors
      where email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    );
$$;

revoke all on function public.is_charter_owner() from public, anon;
revoke all on function public.is_charter_editor() from public, anon;
grant execute on function public.is_charter_owner() to authenticated;
grant execute on function public.is_charter_editor() to authenticated;

-- Владелец видит весь список, редактор — только свою строку (чтобы сайт понял, что доступ есть).
drop policy if exists "charter_editors_read" on public.charter_editors;
create policy "charter_editors_read"
on public.charter_editors for select
to authenticated
using (
  public.is_charter_owner()
  or email = lower(coalesce((select auth.jwt()) ->> 'email', ''))
);

create or replace function public.add_charter_editor(p_email text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_charter_owner() then
    raise insufficient_privilege using message = 'owner_only';
  end if;
  insert into public.charter_editors (email)
  values (lower(btrim(p_email)))
  on conflict (email) do nothing;
end;
$$;

create or replace function public.remove_charter_editor(p_email text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_charter_owner() then
    raise insufficient_privilege using message = 'owner_only';
  end if;
  delete from public.charter_editors where email = lower(btrim(p_email));
end;
$$;

revoke all on function public.add_charter_editor(text) from public, anon;
revoke all on function public.remove_charter_editor(text) from public, anon;
grant execute on function public.add_charter_editor(text) to authenticated;
grant execute on function public.remove_charter_editor(text) to authenticated;

-- Сохранение устава: владелец или редактор (раньше — только владелец).
create or replace function public.update_charter(
  p_expected_revision bigint,
  p_content jsonb
) returns public.charter_state
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_current public.charter_state;
  v_row public.charter_state;
begin
  if not public.is_charter_editor() then
    raise insufficient_privilege using message = 'owner_only';
  end if;

  select * into v_current
  from public.charter_state
  where id = 'main' and revision = p_expected_revision
  for update;

  if not found then
    raise exception 'revision_conflict' using errcode = '40001';
  end if;

  insert into public.charter_revisions (charter_id, revision, content, created_by)
  values (v_current.id, v_current.revision, v_current.content, auth.uid())
  on conflict (charter_id, revision) do nothing;

  update public.charter_state
  set content = p_content,
      revision = revision + 1,
      updated_at = now(),
      updated_by = auth.uid()
  where id = v_current.id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.update_charter(bigint, jsonb) from public, anon;
grant execute on function public.update_charter(bigint, jsonb) to authenticated;

-- История версий — владельцу и редакторам.
drop policy if exists "charter_revision_owner_read" on public.charter_revisions;
create policy "charter_revision_owner_read"
on public.charter_revisions for select
to authenticated
using (public.is_charter_editor());

drop policy if exists "charter_revision_owner_insert" on public.charter_revisions;
create policy "charter_revision_owner_insert"
on public.charter_revisions for insert
to authenticated
with check (public.is_charter_editor());

-- Картинки — владельцу и редакторам.
drop policy if exists "portia_media_owner_insert" on storage.objects;
create policy "portia_media_owner_insert"
on storage.objects for insert
to authenticated
with check (bucket_id = 'portia-media' and public.is_charter_editor());

drop policy if exists "portia_media_owner_update" on storage.objects;
create policy "portia_media_owner_update"
on storage.objects for update
to authenticated
using (bucket_id = 'portia-media' and public.is_charter_editor())
with check (bucket_id = 'portia-media' and public.is_charter_editor());

drop policy if exists "portia_media_owner_delete" on storage.objects;
create policy "portia_media_owner_delete"
on storage.objects for delete
to authenticated
using (bucket_id = 'portia-media' and public.is_charter_editor());

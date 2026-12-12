-- ============================================
-- גרסה 2 - שלב ג: דשבורד ניהול (admin.html)
-- מנהל = משתמש רשום (מייל + סיסמה) שמופיע בטבלת app_admins.
-- כל הפעולות דרך פונקציות שבודקות is_admin() בשרת.
-- ============================================

create table if not exists app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table app_admins enable row level security;
-- אין policies: אי אפשר לקרוא/לכתוב את הטבלה מהאפליקציה

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from app_admins a
    join auth.users u on u.id = a.user_id
    where a.user_id = auth.uid() and coalesce(u.is_anonymous, false) = false
  );
$$;

-- סקירה: כל המשפחות + נתונים
create or replace function admin_overview()
returns table (
  id text, name text, emoji text, join_code text, created_at timestamptz,
  members int, products int, active_products int, trips int, last_trip timestamptz, last_change timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  return query
  select w.id, w.name, w.emoji, w.join_code, w.created_at,
    (select count(*)::int from workspace_members m where m.workspace_id = w.id),
    (select count(*)::int from products p where p.workspace_id = w.id),
    (select count(*)::int from products p where p.workspace_id = w.id and p.in_active_list),
    (select count(*)::int from shopping_history h where h.workspace_id = w.id),
    (select max(h.finished_at) from shopping_history h where h.workspace_id = w.id),
    greatest(
      (select max(m.joined_at) from workspace_members m where m.workspace_id = w.id),
      (select max(h.finished_at) from shopping_history h where h.workspace_id = w.id),
      (select max(p.created_at) from products p where p.workspace_id = w.id)
    )
  from workspaces w
  order by w.created_at desc;
end $$;

-- סיכום כללי
create or replace function admin_stats()
returns json
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  return json_build_object(
    'families', (select count(*) from workspaces),
    'devices', (select count(*) from auth.users where coalesce(is_anonymous, false)),
    'devices_active_7d', (select count(*) from auth.users where coalesce(is_anonymous, false) and last_sign_in_at > now() - interval '7 days'),
    'devices_without_family', (select count(*) from auth.users u where coalesce(u.is_anonymous, false)
                                 and not exists (select 1 from workspace_members m where m.user_id = u.id)),
    'trips_30d', (select count(*) from shopping_history where finished_at > now() - interval '30 days'),
    'products', (select count(*) from products)
  );
end $$;

-- המכשירים המחוברים למשפחה
create or replace function admin_family_members(p_ws text)
returns table (user_id uuid, role text, joined_at timestamptz, last_seen timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  return query
  select m.user_id, m.role, m.joined_at, u.last_sign_in_at, u.created_at
  from workspace_members m join auth.users u on u.id = m.user_id
  where m.workspace_id = p_ws
  order by m.joined_at;
end $$;

create or replace function admin_create_family(p_name text, p_emoji text default '🛒')
returns workspaces
language plpgsql volatile security definer set search_path = public as $$
declare new_ws workspaces;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  if coalesce(trim(p_name), '') = '' or length(p_name) > 40 then raise exception 'bad_name'; end if;
  insert into workspaces (id, name, emoji, pin, sort_order, join_code, created_by)
  values ('f_' || substr(md5(gen_random_uuid()::text), 1, 12), trim(p_name),
          coalesce(nullif(trim(p_emoji), ''), '🛒'), '',
          (select coalesce(max(sort_order), 0) + 1 from workspaces), gen_join_code(), auth.uid())
  returning * into new_ws;
  return new_ws;
end $$;

create or replace function admin_update_family(p_ws text, p_name text, p_emoji text)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  if coalesce(trim(p_name), '') = '' or length(p_name) > 40 then raise exception 'bad_name'; end if;
  update workspaces set name = trim(p_name), emoji = coalesce(nullif(trim(p_emoji), ''), emoji) where id = p_ws;
end $$;

create or replace function admin_regenerate_code(p_ws text)
returns text
language plpgsql volatile security definer set search_path = public as $$
declare code text;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  code := gen_join_code();
  update workspaces set join_code = code where id = p_ws;
  return code;
end $$;

create or replace function admin_remove_member(p_ws text, p_user uuid)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  delete from workspace_members where workspace_id = p_ws and user_id = p_user;
end $$;

-- מחיקת משפחה כולל כל הנתונים שלה
create or replace function admin_delete_family(p_ws text)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  delete from workspace_members where workspace_id = p_ws;
  perform _purge_empty_family(p_ws);
end $$;

revoke all on function admin_overview(), admin_stats(), admin_family_members(text), admin_create_family(text, text),
  admin_update_family(text, text, text), admin_regenerate_code(text), admin_remove_member(text, uuid),
  admin_delete_family(text) from public, anon;
grant execute on function is_admin(), admin_overview(), admin_stats(), admin_family_members(text), admin_create_family(text, text),
  admin_update_family(text, text, text), admin_regenerate_code(text), admin_remove_member(text, uuid),
  admin_delete_family(text) to authenticated;

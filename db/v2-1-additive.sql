-- ============================================
-- גרסה 2 - שלב א: תוספות בלבד (בטוח להריץ בזמן שהאתר הישן עובד)
-- לא משנה ולא מוחק שום דבר שהאתר הנוכחי משתמש בו.
-- דרישה מוקדמת: Authentication → Sign In / Providers → Allow anonymous sign-ins = ON
-- ============================================

-- 1. קוד הזמנה ובעלים לכל משפחה
alter table workspaces add column if not exists join_code text;
alter table workspaces add column if not exists created_by uuid;
create unique index if not exists workspaces_join_code_key on workspaces(join_code);

-- יוצר קוד הזמנה של 8 תווים (בלי תווים מבלבלים כמו 0/O, 1/I)
create or replace function gen_join_code() returns text
language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
  i int;
begin
  loop
    code := '';
    for i in 1..8 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from workspaces where join_code = code);
  end loop;
  return code;
end $$;

-- (קודים למשפחות הקיימות נוצרים רק בשלב ב', כי עד אז טבלת המשפחות עדיין פתוחה לאתר הישן)

-- 2. חברות במשפחה: איזה משתמש (מכשיר/חשבון) שייך לאיזו משפחה
create table if not exists workspace_members (
  workspace_id text not null references workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index if not exists idx_members_user on workspace_members(user_id);
alter table workspace_members enable row level security;

-- ניסיונות הצטרפות - להגבלת ניחוש קודים
create table if not exists join_attempts (
  user_id uuid not null,
  attempted_at timestamptz not null default now()
);
create index if not exists idx_join_attempts on join_attempts(user_id, attempted_at);
alter table join_attempts enable row level security;

-- 3. פונקציית עזר ל-RLS
create or replace function is_member(ws text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from workspace_members
    where workspace_id = ws and user_id = auth.uid()
  );
$$;

-- 4. RPC: יצירת משפחה חדשה (המשתמש הנוכחי הופך לבעלים)
create or replace function create_family(p_name text, p_emoji text default '🛒')
returns workspaces
language plpgsql volatile security definer set search_path = public as $$
declare
  new_ws workspaces;
  next_sort int;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if coalesce(trim(p_name), '') = '' or length(p_name) > 40 then raise exception 'bad_name'; end if;
  if (select count(*) from workspace_members where user_id = auth.uid() and role = 'owner') >= 5 then
    raise exception 'too_many_families';
  end if;

  select coalesce(max(sort_order), 0) + 1 into next_sort from workspaces;

  insert into workspaces (id, name, emoji, pin, sort_order, join_code, created_by)
  values ('f_' || substr(md5(gen_random_uuid()::text), 1, 12), trim(p_name),
          coalesce(nullif(trim(p_emoji), ''), '🛒'), '', next_sort, gen_join_code(), auth.uid())
  returning * into new_ws;

  insert into workspace_members (workspace_id, user_id, role) values (new_ws.id, auth.uid(), 'owner');
  return new_ws;
end $$;

-- 5. RPC: הצטרפות למשפחה עם קוד הזמנה (מוגבל ל-10 ניסיונות בשעה)
create or replace function join_family(p_code text)
returns workspaces
language plpgsql volatile security definer set search_path = public as $$
declare
  ws workspaces;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;

  if (select count(*) from join_attempts
      where user_id = auth.uid() and attempted_at > now() - interval '1 hour') >= 10 then
    raise exception 'rate_limited';
  end if;
  insert into join_attempts (user_id) values (auth.uid());

  select * into ws from workspaces where join_code = upper(trim(p_code));
  if ws.id is null then raise exception 'invalid_code'; end if;

  insert into workspace_members (workspace_id, user_id, role)
  values (ws.id, auth.uid(), 'member')
  on conflict do nothing;
  return ws;
end $$;

-- 6. RPC: החלפת קוד הזמנה (לכל חבר במשפחה)
create or replace function regenerate_join_code(p_ws text)
returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  code text;
begin
  if not is_member(p_ws) then raise exception 'forbidden'; end if;
  code := gen_join_code();
  update workspaces set join_code = code where id = p_ws;
  return code;
end $$;

-- 7. RPC: עדכון שם/אימוג'י
create or replace function update_family(p_ws text, p_name text, p_emoji text)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'forbidden'; end if;
  if coalesce(trim(p_name), '') = '' or length(p_name) > 40 then raise exception 'bad_name'; end if;
  update workspaces set name = trim(p_name), emoji = coalesce(nullif(trim(p_emoji), ''), emoji) where id = p_ws;
end $$;

-- 8. RPC: מספר החברים במשפחה
create or replace function family_member_count(p_ws text)
returns int
language sql stable security definer set search_path = public as $$
  select case when is_member(p_ws)
    then (select count(*)::int from workspace_members where workspace_id = p_ws)
    else 0 end;
$$;

-- מוחק משפחה שאין בה יותר חברים, כולל כל המוצרים/המחלקות/ההיסטוריה שלה
create or replace function _purge_empty_family(p_ws text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if exists (select 1 from workspace_members where workspace_id = p_ws) then return; end if;
  delete from storage.objects where bucket_id = 'product-images' and (storage.foldername(name))[1] = p_ws;
  delete from shopping_history where workspace_id = p_ws;
  delete from products where workspace_id = p_ws;
  delete from categories where workspace_id = p_ws;
  delete from workspaces where id = p_ws;
end $$;
revoke all on function _purge_empty_family(text) from public, anon, authenticated;

-- 9. RPC: יציאה ממשפחה (אם יצא החבר האחרון - הנתונים נמחקים)
create or replace function leave_family(p_ws text)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  delete from workspace_members where workspace_id = p_ws and user_id = auth.uid();
  perform _purge_empty_family(p_ws);
end $$;

-- 10. RPC: מחיקת החשבון והנתונים שלי (נדרש ע"י Google Play)
create or replace function delete_my_account()
returns void
language plpgsql volatile security definer set search_path = public, auth as $$
declare
  ws text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  for ws in select workspace_id from workspace_members where user_id = auth.uid() loop
    delete from workspace_members where workspace_id = ws and user_id = auth.uid();
    perform _purge_empty_family(ws);
  end loop;
  delete from join_attempts where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function create_family(text, text), join_family(text), regenerate_join_code(text),
  update_family(text, text, text), family_member_count(text), leave_family(text), delete_my_account()
  from public, anon;
grant execute on function create_family(text, text), join_family(text), regenerate_join_code(text),
  update_family(text, text, text), family_member_count(text), leave_family(text), delete_my_account(), is_member(text)
  to authenticated;

-- חבר רואה את שורת החברות של עצמו
drop policy if exists "members see own rows" on workspace_members;
create policy "members see own rows" on workspace_members
  for select to authenticated using (user_id = auth.uid());

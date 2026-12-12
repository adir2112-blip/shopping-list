-- שלב 3.5: מסלול חינם / פרימיום לכל משפחה
alter table workspaces add column if not exists plan text not null default 'free';
alter table workspaces add column if not exists premium_until timestamptz;
alter table workspaces drop constraint if exists workspaces_plan_check;
alter table workspaces add constraint workspaces_plan_check check (plan in ('free', 'premium'));

create or replace function is_premium(p_ws text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspaces w where w.id = p_ws and w.plan = 'premium'
                 and (w.premium_until is null or w.premium_until > now()))
$$;
revoke all on function is_premium(text) from public, anon;
grant execute on function is_premium(text) to authenticated;

-- חינם: עד 2 סניפים. פרימיום: עד 12
create or replace function set_family_stores(p_ws text, p_city text, p_stores text[])
returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_max int;
begin
  if not is_member(p_ws) then raise exception 'forbidden'; end if;
  if p_city is not null and length(p_city) > 60 then raise exception 'bad_city'; end if;
  v_max := case when is_premium(p_ws) then 12 else 2 end;
  if coalesce(array_length(p_stores, 1), 0) > v_max then raise exception 'too_many_stores'; end if;
  if exists (select 1 from unnest(coalesce(p_stores, '{}')) s
             where not exists (select 1 from stores t where t.chain || ':' || t.store_id = s)) then
    raise exception 'unknown_store';
  end if;
  update workspaces set shop_city = nullif(trim(p_city), ''), shop_stores = coalesce(p_stores, '{}') where id = p_ws;
end $$;

-- ניהול: מסלולים של כל המשפחות + הענקת פרימיום ידנית
create or replace function admin_plans()
returns table (id text, plan text, premium_until timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  return query select w.id, w.plan, w.premium_until from workspaces w;
end $$;

create or replace function admin_set_plan(p_ws text, p_plan text, p_until timestamptz)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  if p_plan not in ('free', 'premium') then raise exception 'bad_plan'; end if;
  update workspaces set plan = p_plan, premium_until = case when p_plan = 'premium' then p_until end where id = p_ws;
  if not found then raise exception 'not_found'; end if;
end $$;
revoke all on function admin_plans(), admin_set_plan(text, text, timestamptz) from public, anon;
grant execute on function admin_plans(), admin_set_plan(text, text, timestamptz) to authenticated;

-- המשפחה של המייסד: פרימיום לתמיד
update workspaces set plan = 'premium', premium_until = null where join_code = 'SB99WW9X';
select id, name, plan from workspaces;

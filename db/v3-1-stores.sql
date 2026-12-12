-- שלב 3.1: סניפים + עיר קניות למשפחה (להשוואת מחירים)
create table if not exists stores (
  chain text not null,
  store_id text not null,
  name text not null default '',
  city text not null default '',
  address text not null default '',
  updated_at timestamptz not null default now(),
  primary key (chain, store_id)
);
create index if not exists stores_city_idx on stores (city);
alter table stores enable row level security;
drop policy if exists "stores public read" on stores;
create policy "stores public read" on stores for select to anon, authenticated using (true);

-- עיר וסניפים נבחרים לכל משפחה; shop_stores = מערך של 'chain:store_id'
alter table workspaces add column if not exists shop_city text;
alter table workspaces add column if not exists shop_stores text[] not null default '{}';

create or replace function set_family_stores(p_ws text, p_city text, p_stores text[])
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'forbidden'; end if;
  if p_city is not null and length(p_city) > 60 then raise exception 'bad_city'; end if;
  if coalesce(array_length(p_stores, 1), 0) > 12 then raise exception 'too_many_stores'; end if;
  if exists (select 1 from unnest(coalesce(p_stores, '{}')) s
             where not exists (select 1 from stores t where t.chain || ':' || t.store_id = s)) then
    raise exception 'unknown_store';
  end if;
  update workspaces set shop_city = nullif(trim(p_city), ''), shop_stores = coalesce(p_stores, '{}') where id = p_ws;
end $$;
revoke all on function set_family_stores(text, text, text[]) from public, anon;
grant execute on function set_family_stores(text, text, text[]) to authenticated;

-- רשימת ערים שיש בהן סניפים (לבחירה בהגדרות)
create or replace view store_cities with (security_invoker = true) as
  select city, count(*)::int as stores from stores where city <> '' group by city;
grant select on store_cities to anon, authenticated;

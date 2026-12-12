-- שלב 3.2: קטלוג מוצרים + מחירים לפי סניף + קישור מוצר ברשימה לברקוד
create table if not exists catalog (
  code text primary key,
  name text not null,
  qty text not null default '',
  unit text not null default '',
  chains int not null default 1,
  updated_at timestamptz not null default now()
);
create extension if not exists pg_trgm;
create index if not exists catalog_name_trgm on catalog using gin (name gin_trgm_ops);
alter table catalog enable row level security;
drop policy if exists "catalog public read" on catalog;
create policy "catalog public read" on catalog for select to anon, authenticated using (true);

create table if not exists store_prices (
  chain text not null,
  store_id text not null,
  code text not null,
  name text not null default '',
  price numeric(10,2) not null,
  unit_price numeric(10,2),
  updated_at timestamptz not null default now(),
  primary key (chain, store_id, code)
);
create index if not exists store_prices_code on store_prices (code);
alter table store_prices enable row level security;
drop policy if exists "prices public read" on store_prices;
create policy "prices public read" on store_prices for select to anon, authenticated using (true);

alter table products add column if not exists barcode text;

-- טוקן לסקריפט הלילי (נשמר רק hash)
create table if not exists ingest_tokens (token_hash text primary key, label text, created_at timestamptz default now());
alter table ingest_tokens enable row level security;

create or replace function _check_ingest(p_token text) returns void
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from ingest_tokens where token_hash = encode(digest(p_token, 'sha256'), 'hex')) then
    raise exception 'forbidden';
  end if;
end $$;
revoke all on function _check_ingest(text) from public, anon, authenticated;

-- אילו סניפים צריך להוריד (כל מה שמשפחות בחרו)
create or replace function price_targets(p_token text)
returns table (chain text, store_id text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform _check_ingest(p_token);
  return query
    select distinct split_part(s, ':', 1), split_part(s, ':', 2)
    from workspaces, unnest(shop_stores) s;
end $$;

-- קליטת מחירים לסניף (בחלקים: p_reset=true בחלק הראשון מוחק את הישנים)
create or replace function ingest_prices(p_token text, p_chain text, p_store text, p_items jsonb, p_reset boolean)
returns int
language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  perform _check_ingest(p_token);
  if p_reset then delete from store_prices where chain = p_chain and store_id = p_store; end if;
  insert into store_prices (chain, store_id, code, name, price, unit_price)
  select p_chain, p_store, x->>'code', coalesce(x->>'name', ''), (x->>'price')::numeric, nullif(x->>'unit_price', '')::numeric
  from jsonb_array_elements(p_items) x
  where coalesce(x->>'code', '') <> '' and (x->>'price')::numeric > 0
  on conflict (chain, store_id, code) do update set name = excluded.name, price = excluded.price,
    unit_price = excluded.unit_price, updated_at = now();
  get diagnostics n = row_count;
  -- קטלוג: רק ברקודים אמיתיים (8+ ספרות) נכנסים לחיפוש
  insert into catalog (code, name, qty, unit)
  select distinct on (x->>'code') x->>'code', x->>'name', coalesce(x->>'qty', ''), coalesce(x->>'unit', '')
  from jsonb_array_elements(p_items) x
  where length(x->>'code') >= 8 and coalesce(x->>'name', '') <> ''
  on conflict (code) do update set updated_at = now();
  return n;
end $$;

-- אחרי ריצה: כמה רשתות מוכרות כל ברקוד (לדירוג החיפוש)
create or replace function refresh_catalog_chains(p_token text)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform _check_ingest(p_token);
  update catalog c set chains = t.n from (
    select code, count(distinct chain)::int n from store_prices group by code
  ) t where t.code = c.code and c.chains <> t.n;
  delete from catalog c where not exists (select 1 from store_prices p where p.code = c.code)
    and c.updated_at < now() - interval '14 days';
end $$;

revoke all on function price_targets(text), ingest_prices(text, text, text, jsonb, boolean), refresh_catalog_chains(text) from public;
grant execute on function price_targets(text), ingest_prices(text, text, text, jsonb, boolean), refresh_catalog_chains(text) to anon, authenticated;

-- חיפוש מוצר לקישור (מהאפליקציה)
create or replace function search_catalog(p_q text)
returns table (code text, name text, qty text, unit text, chains int)
language sql stable security definer set search_path = public as $$
  select c.code, c.name, c.qty, c.unit, c.chains from catalog c
  where length(trim(p_q)) >= 2 and c.name ilike '%' || replace(trim(p_q), ' ', '%') || '%'
  order by c.chains desc, length(c.name) limit 40;
$$;
grant execute on function search_catalog(text) to authenticated;

-- השוואת סל: לכל רשת שנבחרה, סכום הסל הפעיל לפי המחיר הזול בסניפים שנבחרו
create or replace function basket_compare(p_ws text)
returns table (chain text, total numeric, items_found int, items_missing int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'forbidden'; end if;
  return query
  with sel as (
    select split_part(s, ':', 1) ch, split_part(s, ':', 2) st from workspaces w, unnest(w.shop_stores) s where w.id = p_ws
  ), items as (
    select p.barcode, greatest(coalesce(p.quantity, 1), 1) q from products p
    where p.workspace_id = p_ws and p.in_active_list and p.barcode is not null
  ), best as (
    select sel.ch, i.barcode, i.q, min(sp.price) price
    from sel cross join items i
    left join store_prices sp on sp.chain = sel.ch and sp.store_id = sel.st and sp.code = i.barcode
    group by sel.ch, i.barcode, i.q
  )
  select b.ch, round(sum(b.price * b.q), 2), count(b.price)::int, (count(*) - count(b.price))::int
  from best b group by b.ch order by 2 nulls last;
end $$;
grant execute on function basket_compare(text) to authenticated;

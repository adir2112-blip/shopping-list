-- שלב 3.8: הערה למוצר, כרטיסי מועדון משפחתיים, היסטוריית מחירים

-- 1) הערה למוצר ("רק 3%", "של תנובה")
alter table products add column if not exists note text;

-- 2) כרטיסי מועדון - משותפים לכל המשפחה
create table if not exists loyalty_cards (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null references workspaces(id) on delete cascade,
  name text not null,
  code text not null,
  format text not null default 'CODE128',
  color text,
  created_at timestamptz not null default now()
);
alter table loyalty_cards enable row level security;
drop policy if exists "members all cards" on loyalty_cards;
create policy "members all cards" on loyalty_cards
  for all to authenticated using (is_member(workspace_id)) with check (is_member(workspace_id));

-- 3) היסטוריית מחירים: נשמרת רק כשמחיר או מבצע משתנים (חוסך מקום)
create table if not exists price_history (
  chain text not null,
  store_id text not null,
  code text not null,
  day date not null default current_date,
  price numeric(10,2) not null,
  promo_price numeric(10,2),
  primary key (chain, store_id, code, day)
);
alter table price_history enable row level security;
drop policy if exists "history public read" on price_history;
create policy "history public read" on price_history for select to anon, authenticated using (true);

create or replace function _log_price() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.price is distinct from old.price or new.promo_price is distinct from old.promo_price then
    insert into price_history (chain, store_id, code, day, price, promo_price)
      values (new.chain, new.store_id, new.code, current_date, new.price, new.promo_price)
    on conflict (chain, store_id, code, day) do update set price = excluded.price, promo_price = excluded.promo_price;
  end if;
  return new;
end $$;
drop trigger if exists store_prices_history on store_prices;
create trigger store_prices_history after update on store_prices
  for each row execute function _log_price();

-- נקודת התחלה: המחיר של היום לכל המוצרים שהמשפחות כבר מקושרות אליהם/עוקבות אחריהם
insert into price_history (chain, store_id, code, day, price, promo_price)
select sp.chain, sp.store_id, sp.code, current_date, sp.price, sp.promo_price
from store_prices sp
where exists (select 1 from price_watches w where w.chain = sp.chain and w.store_id = sp.store_id and w.code = sp.code)
   or exists (select 1 from products p where p.barcode = sp.code)
on conflict do nothing;

-- גרף מחיר למוצר: לפי קוד ברקוד וסניפים
create or replace function price_trend(p_items jsonb)
returns table (chain text, day date, price numeric, promo_price numeric)
language sql stable security definer set search_path = public as $$
  select h.chain, h.day, h.price, h.promo_price
  from price_history h
  join jsonb_array_elements(p_items) x on h.chain = x->>'chain' and h.store_id = x->>'store_id' and h.code = x->>'code'
  where h.day >= current_date - 180
  order by h.chain, h.day;
$$;
grant execute on function price_trend(jsonb) to authenticated;

-- חיפוש מוצר לפי ברקוד (סריקה)
create or replace function find_barcode(p_code text)
returns table (code text, name text)
language sql stable security definer set search_path = public as $$
  select code, name from catalog where code = p_code
  union all
  select sp.code, sp.name from store_prices sp where sp.code = p_code and not exists (select 1 from catalog c where c.code = p_code)
  limit 1;
$$;
grant execute on function find_barcode(text) to authenticated;

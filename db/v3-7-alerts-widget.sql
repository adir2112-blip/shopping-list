-- שלב 3.7: התראות מחיר על מוצרים נבחרים + מפתח מכשיר (התראות באנדרואיד וווידג'ט)

create table if not exists price_watches (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null references workspaces(id) on delete cascade,
  product_id uuid,
  product_name text not null,
  chain text not null,
  store_id text not null,
  code text not null,
  last_price numeric(10,2),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  unique (workspace_id, product_id, chain)
);
alter table price_watches enable row level security;
drop policy if exists "members all watches" on price_watches;
create policy "members all watches" on price_watches
  for all to authenticated using (is_member(workspace_id)) with check (is_member(workspace_id));

create table if not exists price_alerts (
  id bigserial primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  watch_id uuid references price_watches(id) on delete cascade,
  product_name text not null,
  chain text not null,
  old_price numeric(10,2),
  new_price numeric(10,2) not null,
  promo_desc text,
  created_at timestamptz not null default now()
);
create index if not exists price_alerts_ws on price_alerts (workspace_id, id desc);
alter table price_alerts enable row level security;
drop policy if exists "members read alerts" on price_alerts;
create policy "members read alerts" on price_alerts
  for select to authenticated using (is_member(workspace_id));

-- רץ בסוף הסנכרון הלילי: ירידה של 3% ומעלה (כולל מבצע לכולם) יוצרת התראה
create or replace function run_price_alerts(p_token text)
returns int
language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  perform _check_ingest(p_token);
  create temp table _cur on commit drop as
    select w.id, w.workspace_id, w.product_name, w.chain, w.last_price, sp.price,
           least(sp.price, coalesce(case when not coalesce(sp.promo_club, false) then sp.promo_price end, sp.price)) as eff,
           sp.promo_desc
    from price_watches w
    join store_prices sp on sp.chain = w.chain and sp.store_id = w.store_id and sp.code = w.code;
  insert into price_alerts (workspace_id, watch_id, product_name, chain, old_price, new_price, promo_desc)
    select workspace_id, id, product_name, chain, last_price, eff, case when eff < price then promo_desc end
    from _cur where last_price is not null and eff <= last_price * 0.97;
  get diagnostics n = row_count;
  update price_watches w set last_price = c.eff, checked_at = now() from _cur c where w.id = c.id;
  delete from price_alerts where created_at < now() - interval '45 days';
  return n;
end $$;
revoke all on function run_price_alerts(text) from public;
grant execute on function run_price_alerts(text) to anon, authenticated;

-- מפתח מכשיר: האפליקציה באנדרואיד שומרת מפתח אקראי, ובשרת נשמר רק ה-hash שלו
create table if not exists device_keys (
  key_hash text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  user_id uuid not null,
  last_alert_id bigint not null default 0,
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
alter table device_keys enable row level security;  -- בלי policies: גישה רק דרך הפונקציות

create or replace function register_device(p_key text, p_ws text)
returns void
language plpgsql volatile security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null or not is_member(p_ws) or length(coalesce(p_key, '')) < 32 then raise exception 'forbidden'; end if;
  insert into device_keys (key_hash, workspace_id, user_id, last_alert_id)
    values (encode(digest(p_key, 'sha256'), 'hex'), p_ws, auth.uid(),
            coalesce((select max(id) from price_alerts where workspace_id = p_ws), 0))
  on conflict (key_hash) do update set workspace_id = excluded.workspace_id, user_id = excluded.user_id,
    last_alert_id = case when device_keys.workspace_id = excluded.workspace_id then device_keys.last_alert_id else excluded.last_alert_id end;
end $$;
revoke all on function register_device(text, text) from public, anon;
grant execute on function register_device(text, text) to authenticated;

create or replace function _device(p_key text) returns device_keys
language sql stable security definer set search_path = public, extensions as $$
  select d.* from device_keys d
  join workspace_members m on m.workspace_id = d.workspace_id and m.user_id = d.user_id
  where d.key_hash = encode(digest(p_key, 'sha256'), 'hex');
$$;
revoke all on function _device(text) from public, anon, authenticated;

-- התראות חדשות למכשיר (ומסמן שנקראו)
create or replace function device_poll(p_key text)
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare d device_keys; r jsonb;
begin
  d := _device(p_key);
  if d.key_hash is null then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', product_name, 'chain', chain,
           'old', old_price, 'new', new_price, 'desc', promo_desc) order by id), '[]'::jsonb)
    into r from price_alerts where workspace_id = d.workspace_id and id > d.last_alert_id;
  update device_keys set last_alert_id = greatest(last_alert_id,
      coalesce((select max(id) from price_alerts where workspace_id = d.workspace_id), 0)), seen_at = now()
    where key_hash = d.key_hash;
  return r;
end $$;
revoke all on function device_poll(text) from public;
grant execute on function device_poll(text) to anon, authenticated;

-- הרשימה הפעילה לווידג'ט
create or replace function device_list(p_key text)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d device_keys; r jsonb;
begin
  d := _device(p_key);
  if d.key_hash is null then return null; end if;
  select jsonb_build_object(
    'family', (select name from workspaces where id = d.workspace_id),
    'left', count(*) filter (where p.status = 'pending'),
    'total', count(*),
    'items', coalesce(jsonb_agg(jsonb_build_object('n', p.name, 'q', p.quantity)
               order by c.sort_order, p.sort_order) filter (where p.status = 'pending'), '[]'::jsonb))
  into r
  from products p join categories c on c.id = p.category_id
  where p.workspace_id = d.workspace_id and p.in_active_list;
  return r;
end $$;
revoke all on function device_list(text) from public;
grant execute on function device_list(text) to anon, authenticated;

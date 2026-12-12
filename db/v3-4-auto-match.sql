-- שלב 3.4: התאמה אוטומטית של מוצרי הרשימה למחירים בסניפים, לפי שם (בלי קישור ידני)
create index if not exists store_prices_name_trgm on store_prices using gin (name gin_trgm_ops);

create or replace function _clean_name(t text) returns text language sql immutable as $$
  select trim(regexp_replace(regexp_replace(coalesce(t, ''), '\(.*?\)', ' ', 'g'), '[*\-"]+', ' ', 'g'))
$$;

-- מחזיר לכל מוצר ברשימה הפעילה את המחיר בכל רשת שהמשפחה בחרה
-- how: exact = ברקוד שנקשר ידנית, code = אותו ברקוד בכמה רשתות, name = התאמת שם לפי רשת (ירקות וכו')
create or replace function product_prices(p_ws text)
returns table (product_id text, chain text, store_id text, code text, item_name text, price numeric, how text)
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  p record; v_name text; v_code text; v_how text;
begin
  if not is_member(p_ws) then raise exception 'forbidden'; end if;
  perform set_config('pg_trgm.word_similarity_threshold', '0.5', true);

  create temp table if not exists _fam (ch text, st text) on commit drop;
  truncate _fam;
  insert into _fam select split_part(s, ':', 1), split_part(s, ':', 2)
    from workspaces w, unnest(w.shop_stores) s where w.id = p_ws;
  if not exists (select 1 from _fam) then return; end if;

  for p in select pr.id, pr.name, pr.barcode from products pr
           where pr.workspace_id = p_ws and pr.in_active_list order by pr.id limit 200 loop
    v_name := _clean_name(p.name);
    v_code := p.barcode; v_how := 'exact';
    if v_code is null and length(v_name) >= 2 then
      -- ברקוד אמיתי שהשם שלו הכי דומה, ושנמכר בהכי הרבה סניפים שלנו
      select sp.code into v_code
      from store_prices sp join _fam f on f.ch = sp.chain and f.st = sp.store_id
      where v_name <% sp.name and length(sp.code) >= 8
      group by sp.code
      order by round(max(word_similarity(v_name, sp.name))::numeric, 1) desc,
               count(*) desc, max(similarity(v_name, sp.name)) desc
      limit 1;
      v_how := 'code';
    end if;

    if v_code is not null then
      return query
        select p.id::text, sp.chain, sp.store_id, sp.code, sp.name, sp.price, v_how
        from store_prices sp join _fam f on f.ch = sp.chain and f.st = sp.store_id
        where sp.code = v_code;
    end if;

    -- רשתות שבהן לא נמצא אותו ברקוד: התאמת שם בתוך הרשת (ירקות, פירות, קודים פנימיים)
    if length(v_name) >= 2 then
      return query
        select distinct on (sp.chain) p.id::text, sp.chain, sp.store_id, sp.code, sp.name, sp.price, 'name'::text
        from store_prices sp join _fam f on f.ch = sp.chain and f.st = sp.store_id
        where v_name <% sp.name
          and (v_code is null or not exists (
                select 1 from store_prices x where x.code = v_code and x.chain = sp.chain and x.store_id = sp.store_id))
          and word_similarity(v_name, sp.name) >= 0.6
        order by sp.chain, (sp.name = v_name) desc,
                 round(word_similarity(v_name, sp.name)::numeric, 1) desc,
                 similarity(v_name, sp.name) desc, sp.price;
    end if;
  end loop;
end $$;
revoke all on function product_prices(text) from public, anon;
grant execute on function product_prices(text) to authenticated;

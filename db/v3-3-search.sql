-- חיפוש מוצר: כל המילים חייבות להופיע, בכל סדר
create or replace function search_catalog(p_q text)
returns table (code text, name text, qty text, unit text, chains int)
language sql stable security definer set search_path = public as $$
  with words as (
    select replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') w
    from unnest(string_to_array(regexp_replace(trim(coalesce(p_q, '')), '\s+', ' ', 'g'), ' ')) w
    where w <> ''
  )
  select c.code, c.name, c.qty, c.unit, c.chains from catalog c
  where length(trim(coalesce(p_q, ''))) >= 2
    and (select count(*) from words) between 1 and 6
    and not exists (select 1 from words where c.name not ilike '%' || words.w || '%')
  order by c.chains desc, (c.name ilike (select w from words limit 1) || '%') desc, length(c.name)
  limit 40;
$$;
grant execute on function search_catalog(text) to authenticated;
select code, name, chains from search_catalog('חלב תנובה 3% 1') limit 8;

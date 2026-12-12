-- ============================================
-- גרסה 2 - שלב ב: נעילה (מריצים רק ברגע המעבר, יחד עם העלאת הקוד החדש)
-- אחרי זה האתר הישן (כניסה עם PIN) מפסיק לעבוד, וכל משפחה רואה רק את הנתונים שלה.
-- ============================================

-- 0. תיקון: Supabase חוסם מחיקה ישירה מ-storage.objects, לכן הפונקציה לא נוגעת בתמונות
create or replace function _purge_empty_family(p_ws text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if exists (select 1 from workspace_members where workspace_id = p_ws) then return; end if;
  delete from shopping_history where workspace_id = p_ws;
  delete from products where workspace_id = p_ws;
  delete from categories where workspace_id = p_ws;
  delete from workspaces where id = p_ws;
end $$;
revoke all on function _purge_empty_family(text) from public, anon, authenticated;

-- 1. קודי הזמנה למשפחות הקיימות + ביטול ה-PIN הישן
update workspaces set join_code = gen_join_code() where join_code is null;
update workspaces set pin = '';
alter table workspaces alter column join_code set not null;

-- 2. הסרת כל ההרשאות הפתוחות
drop policy if exists "allow all categories" on categories;
drop policy if exists "allow all products" on products;
drop policy if exists "allow all history" on shopping_history;
drop policy if exists "allow all workspaces" on workspaces;
drop policy if exists "allow all app_settings" on app_settings;

-- 3. גישה רק לחברי המשפחה
create policy "members read workspace" on workspaces
  for select to authenticated using (is_member(id));
-- יצירה/עדכון/מחיקה של משפחה רק דרך פונקציות ה-RPC

create policy "members all categories" on categories
  for all to authenticated using (is_member(workspace_id)) with check (is_member(workspace_id));
create policy "members all products" on products
  for all to authenticated using (is_member(workspace_id)) with check (is_member(workspace_id));
create policy "members all history" on shopping_history
  for all to authenticated using (is_member(workspace_id)) with check (is_member(workspace_id));
-- app_settings: אין יותר גישה מהאפליקציה (מספרי הטלפון כבר לא נחשפים)

-- מחלקה חייבת להיות של אותה משפחה כמו המוצר
create or replace function check_product_category() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from categories where id = new.category_id and workspace_id = new.workspace_id) then
    raise exception 'category_workspace_mismatch';
  end if;
  return new;
end $$;
drop trigger if exists trg_check_product_category on products;
create trigger trg_check_product_category before insert or update of category_id, workspace_id on products
  for each row execute function check_product_category();

-- 4. תמונות: העלאה/מחיקה רק לתיקייה של המשפחה שלי (קריאה נשארת ציבורית - שמות הקבצים אקראיים)
drop policy if exists "allow public uploads to product-images" on storage.objects;
drop policy if exists "allow public delete from product-images" on storage.objects;
drop policy if exists "allow public read from product-images" on storage.objects;
drop policy if exists "members upload product-images" on storage.objects;
drop policy if exists "members delete product-images" on storage.objects;

create policy "members upload product-images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and is_member((storage.foldername(name))[1]));
create policy "members delete product-images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and is_member((storage.foldername(name))[1]));

-- 5. הצגת קודי ההזמנה של המשפחות הקיימות (להעביר לבני המשפחה)
select id, name, join_code from workspaces order by sort_order;

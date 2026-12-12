-- תיקון: leave_family מוחק משפחה ריקה רק אם הקורא באמת היה חבר בה
create or replace function leave_family(p_ws text)
returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  delete from workspace_members where workspace_id = p_ws and user_id = auth.uid();
  if not found then return; end if;
  perform _purge_empty_family(p_ws);
end $$;

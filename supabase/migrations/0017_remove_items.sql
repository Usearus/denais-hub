-- Swiping an item away takes it off the list whether or not it was checked. It goes the way
-- cleared items go, so Undo brings it back as it was, and a one-time item is forgotten later.

create function home_hub.remove_items(p_token text, p_item_ids uuid[], p_removed boolean)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  perform home_hub.forget_cleared_items();
  update home_hub.shopping_items
     set cleared_at = case when p_removed then now() end
   where id = any(p_item_ids) and (cleared_at is null) = p_removed;
  return home_hub.get_state(p_token);
end;
$$;

revoke all on function home_hub.remove_items(text, uuid[], boolean) from public, anon, authenticated;
grant execute on function home_hub.remove_items(text, uuid[], boolean) to service_role;

notify pgrst, 'reload schema';

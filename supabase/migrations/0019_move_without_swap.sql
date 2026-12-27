-- Moving a meal onto one that is already planned keeps both: the moved dishes go after the ones there.
create or replace function home_hub.move_meal(p_token text, p_date date, p_slot text, p_to_date date, p_to_slot text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform home_hub.require_device(p_token);
  update home_hub.planned_meals
     set meal_date = p_to_date,
         slot = p_to_slot,
         sort_order = sort_order + (select coalesce(max(m.sort_order), 0) + 1 from home_hub.planned_meals m
                                     where m.meal_date = p_to_date and m.slot = p_to_slot)
   where meal_date = p_date and slot = p_slot
     and (p_date, p_slot) <> (p_to_date, p_to_slot);
  return home_hub.get_state(p_token);
end;
$$;

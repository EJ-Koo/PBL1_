-- Apply after 2026-12-03_star_smash_quest_reset.sql.
begin;

create or replace function public.play_star_smash_diaries(
  p_user uuid, p_start boolean default false, p_day date default null,
  p_diary uuid default null, p_round_id uuid default null
) returns json language plpgsql security definer set search_path = public as $$
declare
  v_now timestamptz := clock_timestamp();
  v_round star_smash_rounds%rowtype;
  v_status json;
begin
  perform pg_advisory_xact_lock(hashtextextended('star-smash:' || p_user::text, 0));
  v_status := play_star_smash(p_user, p_start, p_day);
  select * into v_round from star_smash_rounds
    where user_id = p_user and quest_day = (v_status->>'day')::date;
  if not p_start and p_diary is not null and v_round.quest_day = p_day
     and v_round.round_id = p_round_id
     and v_now >= v_round.started_at and v_now < v_round.started_at + interval '20.75 seconds'
     and not (p_diary = any(v_round.smashed_ids))
     and exists (select 1 from diaries d join stars s on s.diary_id = d.id
       where d.id = p_diary and d.user_id = p_user) then
    -- Keep the old bitmask readable by legacy clients; all accepted IDs are stored below.
    if v_round.hits < 1048575 then
      v_round.hits := v_round.hits | (v_round.hits + 1);
    end if;
    v_round.smashed_ids := array_append(v_round.smashed_ids, p_diary);
    update star_smash_rounds set hits = v_round.hits, smashed_ids = v_round.smashed_ids
      where user_id = p_user and quest_day = p_day;
    perform adjust_coins(p_user, 1, 'quest', 'star_smash:' || v_round.round_id::text || ':' || p_diary::text);
  end if;
  return (v_status::jsonb || jsonb_build_object(
    'round_id', v_round.round_id, 'hits', coalesce(v_round.hits, 0),
    'destroyed_ids', coalesce(v_round.smashed_ids, '{}'::uuid[])
  ))::json;
end;
$$;

commit;

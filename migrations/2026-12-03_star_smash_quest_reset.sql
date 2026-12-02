-- Apply after 2026-12-03_star_smash_quest_planets.sql and the daily quest reset migration.
begin;
set local lock_timeout = '5s';

alter table public.star_smash_rounds
  add column if not exists round_id uuid not null default gen_random_uuid();

drop function if exists public.play_star_smash_diaries(uuid, boolean, date, uuid);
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
     and v_round.hits < 1048575 and not (p_diary = any(v_round.smashed_ids))
     and exists (select 1 from diaries d join stars s on s.diary_id = d.id
       where d.id = p_diary and d.user_id = p_user) then
    v_round.hits := v_round.hits | (v_round.hits + 1);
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

create or replace function public.reset_all_daily_quests(p_user uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_status json;
  v_day date;
begin
  perform pg_advisory_xact_lock(hashtextextended('star-smash:' || p_user::text, 0));
  v_status := reset_daily_quests(p_user);
  v_day := (v_status->>'day')::date;
  delete from star_smash_rounds where user_id = p_user and (
    quest_day = v_day or (quest_day = v_day - 1 and started_at > clock_timestamp() - interval '20.75 seconds')
  );
  return v_status;
end;
$$;

revoke all on function public.play_star_smash_diaries(uuid, boolean, date, uuid, uuid) from public, anon, authenticated;
grant execute on function public.play_star_smash_diaries(uuid, boolean, date, uuid, uuid) to service_role;
revoke all on function public.reset_all_daily_quests(uuid) from public, anon, authenticated;
grant execute on function public.reset_all_daily_quests(uuid) to service_role;
commit;

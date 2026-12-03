-- Apply after the daily diary and meteor quest/reset migrations.
begin;
set local lock_timeout = '5s';

alter table public.daily_quest_claims
  drop constraint if exists daily_quest_claims_reward_check,
  add constraint daily_quest_claims_reward_check check (reward in (5, 10));
alter table public.meteor_quest_state
  drop constraint if exists meteor_quest_state_cleared_mask_check,
  add constraint meteor_quest_state_cleared_mask_check check (cleared_mask between 0 and 31);

create or replace function public.sync_daily_quest(p_user uuid, p_reset boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_now timestamptz := clock_timestamp();
  v_day date := (v_now at time zone 'Asia/Seoul')::date;
  v_start timestamptz := v_day::timestamp at time zone 'Asia/Seoul';
  v_end timestamptz := (v_day + 1)::timestamp at time zone 'Asia/Seoul';
  v_cycle integer;
  v_cutoff timestamptz;
  v_diary uuid;
  v_allowed boolean;
  v_complete boolean;
  v_reward integer;
  v_awarded integer := 0;
  v_coins integer;
begin
  insert into daily_quest_state(user_id, quest_day) values (p_user, v_day)
    on conflict (user_id, quest_day) do nothing;
  -- 같은 사용자/한국 날짜의 조회·지급·초기화는 이 행으로 직렬화합니다.
  select cycle, eligible_after into v_cycle, v_cutoff from daily_quest_state
    where user_id = p_user and quest_day = v_day for update;

  select value = 'true'::jsonb into v_allowed from app_config where key = 'allow_test_reset';
  v_allowed := coalesce(v_allowed, false);
  if p_reset then
    if not v_allowed then raise exception 'test_reset_disabled'; end if;
    v_cycle := v_cycle + 1;
    v_cutoff := clock_timestamp();
    update daily_quest_state set cycle = v_cycle, eligible_after = v_cutoff
      where user_id = p_user and quest_day = v_day;
  end if;

  select reward into v_reward from daily_quest_claims
    where user_id = p_user and quest_day = v_day and cycle = v_cycle;
  v_complete := found;
  v_reward := coalesce(v_reward, 10);

  if not p_reset and not v_complete then
    select id into v_diary from diaries where user_id = p_user
      and content ~ '[^[:space:]]'
      and created_at >= v_start and created_at < v_end
      and (v_cutoff is null or created_at >= v_cutoff)
      order by created_at, id limit 1;
    if found then
      insert into daily_quest_claims(user_id, quest_day, cycle, diary_id, reward)
        values (p_user, v_day, v_cycle, v_diary, v_reward)
        on conflict (user_id, quest_day, cycle) do nothing;
      if found then
        -- 보상 기록·지갑·거래 기록을 한 트랜잭션으로 반영합니다. 실패 시 함께 취소됩니다.
        perform adjust_coins(p_user, v_reward, 'quest', 'daily_diary:' || v_day::text || ':' || v_cycle::text);
        v_awarded := v_reward;
      end if;
      v_complete := true;
    end if;
  end if;

  v_coins := ensure_wallet(p_user);
  return json_build_object('quest_id', 'daily_diary', 'day', v_day, 'cycle', v_cycle,
    'completed', v_complete, 'progress', case when v_complete then 1 else 0 end,
    'target', 1, 'reward', v_reward, 'awarded', v_awarded, 'coins', v_coins,
    'reset_allowed', v_allowed, 'after_reset', v_cutoff is not null, 'next_reset_at', v_end);
end;
$$;

create or replace function public.sync_meteor_quest(
  p_user uuid, p_day date default null, p_meteor integer default null, p_cycle integer default null
)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_day date := (clock_timestamp() at time zone 'Asia/Seoul')::date;
  v_cycle integer;
  v_mask integer;
  v_new_mask integer;
  v_awarded integer := 0;
  v_target integer := 5;
  v_reward integer := 5;
begin
  perform pg_advisory_xact_lock(hashtextextended('meteor-quest:' || p_user::text, 0));
  insert into meteor_quest_state(user_id, quest_day) values (p_user, v_day)
    on conflict do nothing;
  select cycle, cleared_mask into v_cycle, v_mask from meteor_quest_state
    where user_id = p_user and quest_day = v_day for update;

  -- Preserve cycles that already paid under the old three-meteor rule.
  if v_mask = 7 and exists (
    select 1 from coin_logs where user_id = p_user and reason = 'quest' and delta = 3
      and ref in (
        'daily_meteors:' || v_day::text || ':' || v_cycle::text,
        case when v_cycle = 0 then 'daily_meteors:' || v_day::text end
      )
  ) then
    v_target := 3;
    v_reward := 3;
  end if;

  -- Older clients omit the cycle. Current clients can reject taps from before reset.
  if p_meteor between 1 and v_target and p_day = v_day and (p_cycle is null or p_cycle = v_cycle) then
    v_new_mask := v_mask | (1 << (p_meteor - 1));
    if v_new_mask <> v_mask then
      update meteor_quest_state set cleared_mask = v_new_mask
        where user_id = p_user and quest_day = v_day;
      if v_new_mask = (1 << v_target) - 1 then
        perform adjust_coins(p_user, v_reward, 'quest', 'daily_meteors:' || v_day::text || ':' || v_cycle::text);
        v_awarded := v_reward;
      end if;
    end if;
    v_mask := v_new_mask;
  end if;

  return json_build_object(
    'day', v_day, 'cycle', v_cycle, 'awarded', v_awarded, 'target', v_target, 'reward', v_reward,
    'cleared', array(select id from generate_series(1, v_target) as meteor(id)
      where (v_mask & (1 << (id - 1))) <> 0 order by id)
  );
end;
$$;

commit;

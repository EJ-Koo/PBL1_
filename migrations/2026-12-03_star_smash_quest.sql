begin;

create table if not exists public.star_smash_rounds (
  user_id uuid not null references auth.users(id) on delete cascade,
  quest_day date not null,
  started_at timestamptz not null,
  hits integer not null default 0 check (hits between 0 and 1048575),
  primary key (user_id, quest_day)
);

alter table public.star_smash_rounds enable row level security;
revoke all on public.star_smash_rounds from public, anon, authenticated;
grant all on public.star_smash_rounds to service_role;

create or replace function public.play_star_smash(
  p_user uuid, p_start boolean default false, p_day date default null, p_slot integer default null
) returns json language plpgsql security definer set search_path = public as $$
declare
  v_now timestamptz := clock_timestamp();
  v_day date := (v_now at time zone 'Asia/Seoul')::date;
  v_round star_smash_rounds%rowtype;
  v_elapsed numeric;
  v_bit integer;
begin
  -- A round started just before midnight can finish without rolling into a new round.
  if not p_start and (
    p_day = v_day - 1 or (p_day is null and exists (
      select 1 from star_smash_rounds
      where user_id = p_user and quest_day = v_day - 1 and started_at > v_now - interval '20 seconds'
    ))
  ) then
    v_day := v_day - 1;
  end if;
  if p_start then
    insert into star_smash_rounds(user_id, quest_day, started_at) values (p_user, v_day, v_now)
      on conflict do nothing;
  end if;
  select * into v_round from star_smash_rounds
    where user_id = p_user and quest_day = v_day for update;
  if not found then return json_build_object('day', v_day, 'elapsed_ms', null, 'hits', 0); end if;

  v_elapsed := extract(epoch from (v_now - v_round.started_at));
  -- One star per second. A short grace period allows taps made just before a slot changes.
  if p_day = v_day and p_slot between 0 and 19
     and v_elapsed >= p_slot - 0.15 and v_elapsed < p_slot + 1.75 then
    v_bit := 1 << p_slot;
    if (v_round.hits & v_bit) = 0 then
      v_round.hits := v_round.hits | v_bit;
      update star_smash_rounds set hits = v_round.hits where user_id = p_user and quest_day = v_day;
      perform adjust_coins(p_user, 1, 'quest', 'star_smash:' || v_day::text || ':' || p_slot::text);
    end if;
  end if;
  return json_build_object('day', v_day,
    'elapsed_ms', greatest(0, least(20000, floor(v_elapsed * 1000)::integer)),
    'hits', v_round.hits);
end;
$$;

revoke all on function public.play_star_smash(uuid, boolean, date, integer) from public, anon, authenticated;
grant execute on function public.play_star_smash(uuid, boolean, date, integer) to service_role;
commit;

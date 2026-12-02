-- Apply after 2026-11-17_group_social.sql. No diaries, coins or existing messages are reset.
begin;
create table if not exists public.group_member_pokes (
 id bigint generated always as identity primary key,
 group_id uuid not null references public.groups(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 recipient_id uuid not null references auth.users(id) on delete cascade,
 client_id uuid not null,
 created_at timestamptz not null default now(),
 check(sender_id<>recipient_id),unique(sender_id,client_id)
);
create index if not exists group_member_pokes_cooldown on public.group_member_pokes(sender_id,recipient_id,created_at desc);
create index if not exists group_member_pokes_rate on public.group_member_pokes(sender_id,created_at desc);
alter table public.group_member_pokes enable row level security;
revoke all on public.group_member_pokes from public,anon,authenticated;
grant all on public.group_member_pokes to service_role;
revoke all on sequence public.group_member_pokes_id_seq from public,anon,authenticated;
grant usage,select on sequence public.group_member_pokes_id_seq to service_role;
alter table public.group_notifications drop constraint if exists group_notifications_kind_check;
alter table public.group_notifications add constraint group_notifications_kind_check check(kind in ('chat','diary','poke'));

create or replace function public.send_group_member_poke(p_user uuid,p_group uuid,p_recipient uuid,p_client uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_row group_member_pokes; v_count integer;
begin
 if p_user=p_recipient then raise exception 'poke_self'; end if;
 -- Membership locks also prevent a departure racing the queue insertion.
 perform 1 from group_members where group_id=p_group and user_id in (p_user,p_recipient) order by user_id for share;
 select count(*) into v_count from group_members where group_id=p_group and user_id in (p_user,p_recipient);
 if v_count<>2 then raise exception 'group_not_found'; end if;
 perform pg_advisory_xact_lock(hashtext('group_member_pokes'),hashtext(p_user::text));
 select * into v_row from group_member_pokes where sender_id=p_user and client_id=p_client;
 if found then
  if v_row.group_id<>p_group or v_row.recipient_id<>p_recipient then raise exception 'poke_retry_conflict'; end if;
  return jsonb_build_object('id',v_row.id::text,'queued',true,'cooldown_seconds',60);
 end if;
 if exists(select 1 from group_member_pokes where sender_id=p_user and recipient_id=p_recipient and created_at>now()-interval '1 minute')
  or (select count(*) from group_member_pokes where sender_id=p_user and created_at>now()-interval '1 minute')>=10
 then raise exception 'poke_rate_limit'; end if;
 if not exists(select 1 from group_push_devices where user_id=p_recipient and active) then raise exception 'poke_unavailable'; end if;
 insert into group_member_pokes(group_id,sender_id,recipient_id,client_id) values(p_group,p_user,p_recipient,p_client) returning * into v_row;
 -- The existing delivery trigger fans out ONLY to this recipient's active devices.
 insert into group_notifications(group_id,user_id,kind,source_id) values(p_group,p_recipient,'poke',v_row.id::text);
 return jsonb_build_object('id',v_row.id::text,'queued',true,'cooldown_seconds',60);
end $$;
revoke all on function public.send_group_member_poke(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.send_group_member_poke(uuid,uuid,uuid,uuid) to service_role;

create or replace function public.claim_group_push_jobs(p_limit integer default 30)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb; begin
 update group_push_deliveries set state='failed' where state='sending' and attempts>=5 and retry_at<now();
 with candidates as (
  select d.notification_id,d.device_id from group_push_deliveries d
  where ((d.state='pending' and d.retry_at<=now()) or (d.state='sending' and d.retry_at<now())) and d.attempts<5
  order by d.notification_id for update skip locked limit least(greatest(p_limit,1),100)
 ), claimed as (
  update group_push_deliveries d set state='sending',attempts=attempts+1,retry_at=now()+interval '5 minutes'
  from candidates c where d.notification_id=c.notification_id and d.device_id=c.device_id returning d.*
 )
 select coalesce(jsonb_agg(jsonb_build_object('notification_id',c.notification_id::text,'device_id',c.device_id,
  'attempts',c.attempts,'kind',n.kind,'source_id',n.source_id,'group_id',n.group_id,'user_id',n.user_id,
  'platform',p.platform,'subscription',p.subscription,
  'valid',p.active and p.user_id=n.user_id and exists(select 1 from group_members gm where gm.group_id=n.group_id and gm.user_id=n.user_id)
    and (n.kind='chat' or (n.kind='diary' and exists(select 1 from diary_groups dg join diaries di on di.id=dg.diary_id
       where dg.group_id=n.group_id and dg.diary_id::text=n.source_id and di.visibility in ('friends','public')))
       or (n.kind='poke' and exists(select 1 from group_member_pokes pk join group_members sender
         on sender.group_id=pk.group_id and sender.user_id=pk.sender_id
         where pk.id::text=n.source_id and pk.group_id=n.group_id and pk.recipient_id=n.user_id))))), '[]'::jsonb)
 into result from claimed c join group_notifications n on n.id=c.notification_id join group_push_devices p on p.id=c.device_id;
 return result;
end $$;
revoke all on function public.claim_group_push_jobs(integer) from public,anon,authenticated;
grant execute on function public.claim_group_push_jobs(integer) to service_role;

commit;

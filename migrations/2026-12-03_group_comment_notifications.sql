-- Apply AFTER 2026-12-02_group_diary_comments.sql and 2026-12-02_group_member_pokes.sql.
-- New replies only. Existing diaries, replies and balances are preserved.
begin;
alter table public.group_notifications drop constraint if exists group_notifications_kind_check;
alter table public.group_notifications add constraint group_notifications_kind_check check(kind in ('chat','diary','poke','comment'));

create or replace function public.queue_group_comment_notification() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_owner uuid;
begin
 if new.deleted_at is not null then return new; end if;
 -- Keep sharing, author and recipient membership stable until this insert commits.
 perform 1 from group_members where group_id=new.group_id and user_id=new.author_id for share;
 if not found then return new; end if;
 select di.user_id into v_owner from diaries di
 join diary_groups dg on dg.diary_id=di.id and dg.group_id=new.group_id
 join group_members owner on owner.group_id=new.group_id and owner.user_id=di.user_id
 where di.id=new.diary_id and di.visibility in ('friends','public')
 for share of di,dg,owner;
 if not found or v_owner=new.author_id then return new; end if;
 insert into group_notifications(group_id,user_id,kind,source_id)
 values(new.group_id,v_owner,'comment',new.id::text) on conflict do nothing;
 return new;
end $$;
revoke all on function public.queue_group_comment_notification() from public,anon,authenticated;
drop trigger if exists group_comment_notification on public.group_diary_comments;
create trigger group_comment_notification after insert on public.group_diary_comments
 for each row execute function public.queue_group_comment_notification();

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
  'diary_id',(select cm.diary_id from group_diary_comments cm where n.kind='comment' and cm.id::text=n.source_id and cm.group_id=n.group_id),
  'platform',p.platform,'subscription',p.subscription,
  'valid',p.active and p.user_id=n.user_id and exists(select 1 from group_members gm where gm.group_id=n.group_id and gm.user_id=n.user_id)
    and ((n.kind='comment' and exists(select 1 from group_diary_comments cm
       join diaries di on di.id=cm.diary_id join diary_groups dg on dg.diary_id=di.id and dg.group_id=cm.group_id
       join group_members sender on sender.group_id=cm.group_id and sender.user_id=cm.author_id
       where cm.id::text=n.source_id and cm.group_id=n.group_id and cm.deleted_at is null
         and di.user_id=n.user_id and cm.author_id<>n.user_id and di.visibility in ('friends','public'))) or n.kind='chat' or (n.kind='diary' and exists(select 1 from diary_groups dg join diaries di on di.id=dg.diary_id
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

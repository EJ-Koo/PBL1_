-- Deploy BEFORE enabling self-service account deletion. No accounts are deleted by applying this file.
begin;
create or replace function public.preserve_groups_before_account_delete()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare owned record; successor uuid;
begin
  -- Auth deletion cascades personal diaries/photos metadata, balances and memberships.
  -- Transfer a shared group to its earliest remaining member before the owner FK cascades.
  for owned in select id from public.groups where user_id=old.id order by id for update loop
    successor := null;
    select user_id into successor from public.group_members
      where group_id=owned.id and user_id<>old.id order by joined_at,user_id limit 1 for update;
    if successor is not null then
      update public.groups set user_id=successor where id=owned.id;
    end if;
  end loop;
  -- Do not retain authored text under an anonymous avatar after withdrawal.
  delete from public.group_messages where sender_id=old.id;
  delete from public.group_diary_comments where author_id=old.id;
  return old;
end $$;
revoke all on function public.preserve_groups_before_account_delete() from public,anon,authenticated;
drop trigger if exists preserve_groups_on_account_delete on auth.users;
create trigger preserve_groups_on_account_delete before delete on auth.users
for each row execute function public.preserve_groups_before_account_delete();

create or replace function public.account_storage_for_deletion(p_user uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare result jsonb;
begin
  if not exists(select 1 from pg_trigger where tgname='preserve_groups_on_account_delete'
      and tgrelid='auth.users'::regclass and tgenabled in ('O','A')) then
    raise exception 'account_deletion_not_configured';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('bucket_id',q.bucket_id,'name',q.name)),'[]'::jsonb)
    into result from (select bucket_id,name from storage.objects
      where owner_id=p_user::text or (bucket_id='diary-photos' and name like p_user::text||'/%')
      order by bucket_id,name limit 200) q;
  return result;
end $$;
revoke all on function public.account_storage_for_deletion(uuid) from public,anon,authenticated;
grant execute on function public.account_storage_for_deletion(uuid) to service_role;
commit;

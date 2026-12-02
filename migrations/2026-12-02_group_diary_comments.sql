-- Apply after 2026-11-17_group_social.sql. Existing diaries and coins are unchanged.
begin;
create table if not exists public.group_diary_comments (
 id bigint generated always as identity primary key,
 group_id uuid not null references public.groups(id) on delete cascade,
 diary_id uuid not null references public.diaries(id) on delete cascade,
 author_id uuid references auth.users(id) on delete set null,
 client_id uuid not null,
 body text not null,
 created_at timestamptz not null default now(),
 deleted_at timestamptz,
 check((deleted_at is null and length(btrim(body)) between 1 and 1000 and body ~ '[^[:space:]]') or (deleted_at is not null and body='')),
 unique(group_id,diary_id,author_id,client_id)
);
create index if not exists group_diary_comments_page on public.group_diary_comments(group_id,diary_id,id desc) where deleted_at is null;
create index if not exists group_diary_comments_rate on public.group_diary_comments(author_id,created_at desc);
alter table public.group_diary_comments enable row level security;
revoke all on public.group_diary_comments from public,anon,authenticated;
grant all on public.group_diary_comments to service_role;
revoke all on sequence public.group_diary_comments_id_seq from public,anon,authenticated;
grant usage,select on sequence public.group_diary_comments_id_seq to service_role;

-- p_user is supplied by the backend's verified access token, never by request JSON.
create or replace function public.group_diary_comments_action(p_user uuid,p_group uuid,p_diary uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_before bigint; v_id bigint; v_body text; v_row group_diary_comments; v_result jsonb;
begin
 perform 1 from group_members where group_id=p_group and user_id=p_user for share;
 if not found then raise exception 'group_not_found'; end if;
 -- Lock the sharing rows so unsharing/privatizing/leaving cannot race a comment write.
 perform 1 from diary_groups dg join diaries d on d.id=dg.diary_id
 join group_members gm on gm.group_id=p_group and gm.user_id=d.user_id
 where dg.group_id=p_group and d.id=p_diary and d.visibility in ('friends','public') for share of dg,d,gm;
 if not found then raise exception 'diary_not_found'; end if;
 if p_action='list' then
  v_before=coalesce((p_data->>'before')::bigint,9223372036854775807);
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id::text,'author_id',q.author_id,'body',q.body,
   'created_at',q.created_at,'avatar_path',p.avatar_path,'nickname',coalesce(p.nickname,'탈퇴한 멤버')) order by q.id),'[]'::jsonb)
  into v_result from (select * from group_diary_comments where group_id=p_group and diary_id=p_diary
   and deleted_at is null and id<v_before order by id desc limit 30) q left join profiles p on p.user_id=q.author_id;
  return jsonb_build_object('items',v_result,'has_more',exists(select 1 from group_diary_comments
   where group_id=p_group and diary_id=p_diary and deleted_at is null and id<(select min((x->>'id')::bigint) from jsonb_array_elements(v_result) x)));
 elsif p_action='send' then
  v_body=btrim(p_data->>'body');
  if v_body is null or length(v_body) not between 1 and 1000 or v_body !~ '[^[:space:]]' then raise exception 'invalid_comment'; end if;
  perform pg_advisory_xact_lock(hashtext('group_diary_comments'),hashtext(p_user::text));
  select * into v_row from group_diary_comments where group_id=p_group and diary_id=p_diary
   and author_id=p_user and client_id=(p_data->>'client_id')::uuid;
  if found then
   if v_row.deleted_at is not null then raise exception 'comment_not_found'; end if;
   if v_row.body<>v_body then raise exception 'comment_retry_conflict'; end if;
   v_id=v_row.id;
  else
   if (select count(*) from group_diary_comments where author_id=p_user and created_at>now()-interval '1 minute')>=20 then raise exception 'comment_rate_limit'; end if;
   insert into group_diary_comments(group_id,diary_id,author_id,client_id,body)
    values(p_group,p_diary,p_user,(p_data->>'client_id')::uuid,v_body) returning id into v_id;
  end if;
  select jsonb_build_object('id',c.id::text,'author_id',c.author_id,'body',c.body,'created_at',c.created_at,
   'avatar_path',p.avatar_path,'nickname',coalesce(p.nickname,'멤버')) into v_result from group_diary_comments c
   left join profiles p on p.user_id=c.author_id where c.id=v_id;
  return v_result;
 elsif p_action='delete' then
  update group_diary_comments set body='',deleted_at=coalesce(deleted_at,now()) where id=(p_data->>'id')::bigint and group_id=p_group and diary_id=p_diary and author_id=p_user returning id into v_id;
  if not found then raise exception 'comment_not_found'; end if;
  return jsonb_build_object('id',v_id::text);
 else raise exception 'invalid_comment'; end if;
end $$;
revoke all on function public.group_diary_comments_action(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.group_diary_comments_action(uuid,uuid,uuid,text,jsonb) to service_role;
commit;

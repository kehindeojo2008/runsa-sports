-- Run once in Supabase SQL Editor on a fresh project.
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text, full_name text, department text,
 role text not null default 'director' check(role in ('director','admin')),
 approval_status text not null default 'pending' check(approval_status in ('pending','approved','rejected'))
);
create function public.new_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 insert into public.profiles(id,email,full_name,department)
 values(new.id,new.email,new.raw_user_meta_data->>'full_name',new.raw_user_meta_data->>'department');
 return new;
end; $$;
create trigger create_profile after insert on auth.users for each row execute function public.new_profile();
alter table public.profiles enable row level security;
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated, anon;
create function public.is_approved_director() returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='director' and approval_status='approved');
$$;
revoke all on function public.is_approved_director() from public;
grant execute on function public.is_approved_director() to authenticated, anon;
create policy profile_read on public.profiles for select to authenticated using (id=auth.uid() or public.is_admin());
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
create policy profile_admin_update on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant update on public.profiles to authenticated;

create table public.content (
 id text primary key default gen_random_uuid()::text,
 kind text not null check(kind in ('news','fixtures','results','track_fixtures','track_results','gallery','executives','athletes','meta')),
 data jsonb not null check(jsonb_typeof(data)='object'),
 status text not null default 'pending' check(status in ('pending','published','rejected')),
 author_id uuid references auth.users(id) on delete set null default auth.uid(),
 created_at timestamptz not null default now()
);
alter table public.content enable row level security;
create unique index content_unique_event_slot on public.content (
 (data->>'date'),
 (data->>'time'),
 (lower(btrim(data->>'venue')))
)
where kind in ('fixtures','track_fixtures')
 and status in ('pending','published')
 and coalesce(btrim(data->>'date'),'') <> ''
 and coalesce(btrim(data->>'time'),'') <> ''
 and coalesce(btrim(data->>'venue'),'') <> '';
create function public.sanitize_director_data(input_data jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare safe_data jsonb;
begin
 if jsonb_typeof(input_data) <> 'object' then raise exception 'Submission data must be an object'; end if;
 if exists(select 1 from jsonb_each(input_data) where jsonb_typeof(value) <> 'string') then
  raise exception 'Submission fields must be text';
 end if;
 if exists(select 1 from jsonb_each(input_data)
   where key in ('image','homeLogo','awayLogo') and value #>> '{}' <> ''
   and not ((value #>> '{}') ~ '^https://[A-Za-z0-9./_%?=&:#-]+$'
     or (value #>> '{}') ~ '^data:image/webp;base64,[A-Za-z0-9+/=]+$')) then
  raise exception 'Invalid image';
 end if;
 if exists(select 1 from jsonb_each(input_data)
   where key in ('homeScore','awayScore') and value #>> '{}' !~ '^[0-9]+$') then
  raise exception 'Scores must be non-negative whole numbers';
 end if;
 select coalesce(jsonb_object_agg(key,case
   when key not in ('image','homeLogo','awayLogo') then
    to_jsonb(replace(replace(replace(replace(replace(value #>> '{}','&','&amp;'),'<','&lt;'),'>','&gt;'),'"','&quot;'),chr(39),'&#39;'))
   else value end),'{}'::jsonb)
 into safe_data
 from jsonb_each(input_data)
 where key = any(array[
  'title','category','date','summary','content','image','homeTeam','awayTeam','venue','sport','matchup','caption','status','createdAt',
  'homeLogo','awayLogo','home','away','homeScore','awayScore','time','event','first','firstMark','second','secondMark','third','thirdMark','notes'
 ]);
 return safe_data;
end; $$;
create function public.validate_director_event_slot(input_kind text,input_data jsonb) returns void language plpgsql immutable set search_path = '' as $$
begin
 if input_kind in ('fixtures','track_fixtures') and (
   coalesce(input_data->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or
   coalesce(input_data->>'time','') !~ '^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$' or
   coalesce(btrim(input_data->>'venue'),'') = ''
 ) then
  raise exception 'Choose a valid date, start time, and venue for this event';
 end if;
end; $$;
create function public.prepare_content() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if tg_op='INSERT' then
  -- Director text is rendered as text, never trusted HTML.
  if not public.is_admin() then
   if new.kind not in ('news','fixtures','gallery','results','track_fixtures','track_results') then raise exception 'Invalid submission type'; end if;
   new.data := public.sanitize_director_data(new.data);
   perform public.validate_director_event_slot(new.kind,new.data);
  end if;
  new.author_id := auth.uid();
  if public.is_admin() then new.status := 'published'; else new.status := 'pending'; end if;
 end if;
 return new;
end; $$;
create trigger prepare_content before insert on public.content for each row execute function public.prepare_content();
create function public.protect_director_content_update() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if public.is_admin() then return new; end if;
 if auth.uid() is null or old.author_id is distinct from auth.uid() then raise exception 'You can only edit your own submissions'; end if;
 if new.id is distinct from old.id or new.kind is distinct from old.kind or
    new.author_id is distinct from old.author_id or new.status is distinct from old.status or
    new.created_at is distinct from old.created_at then
  raise exception 'Submission ownership and approval status cannot be changed';
 end if;
 if old.status='pending' then
  if new.kind not in ('news','fixtures','gallery','results','track_fixtures','track_results') then raise exception 'Invalid submission type'; end if;
  new.data := public.sanitize_director_data(new.data);
  perform public.validate_director_event_slot(new.kind,new.data);
  return new;
 end if;
 if old.status='published' and old.kind in ('fixtures','results') and
    (new.data - array['homeScore','awayScore']) = (old.data - array['homeScore','awayScore']) then
  if (new.data ? 'homeScore' and (jsonb_typeof(new.data->'homeScore') <> 'string' or new.data->>'homeScore' !~ '^[0-9]+$')) or
     (new.data ? 'awayScore' and (jsonb_typeof(new.data->'awayScore') <> 'string' or new.data->>'awayScore' !~ '^[0-9]+$')) then
   raise exception 'Scores must be non-negative whole numbers';
  end if;
  return new;
 end if;
 if old.status='published' and old.kind='track_results' and
    (new.data - array['firstMark','secondMark','thirdMark']) = (old.data - array['firstMark','secondMark','thirdMark']) then
  if (new.data ? 'firstMark' and jsonb_typeof(new.data->'firstMark') <> 'string') or
     (new.data ? 'secondMark' and jsonb_typeof(new.data->'secondMark') <> 'string') or
     (new.data ? 'thirdMark' and jsonb_typeof(new.data->'thirdMark') <> 'string') then
   raise exception 'Track marks must be text';
  end if;
  return new;
 end if;
 raise exception 'Published submissions only allow score updates';
end; $$;
create trigger protect_director_content_update before update on public.content for each row execute function public.protect_director_content_update();
create policy content_read on public.content for select using
 (status='published' or (author_id=auth.uid() and public.is_approved_director()) or public.is_admin());
create policy content_insert on public.content for insert to authenticated with check
 (public.is_admin() or (author_id=auth.uid() and public.is_approved_director() and status='pending' and kind in ('news','fixtures','gallery','results','track_fixtures','track_results')));
create policy content_update on public.content for update to authenticated using
 (public.is_admin() or (author_id=auth.uid() and public.is_approved_director() and status='pending') or (author_id=auth.uid() and public.is_approved_director() and status='published' and kind in ('fixtures','results','track_results')))
 with check
 (public.is_admin() or (author_id=auth.uid() and public.is_approved_director() and status='pending') or (author_id=auth.uid() and public.is_approved_director() and status='published' and kind in ('fixtures','results','track_results')));
create policy content_delete on public.content for delete to authenticated using
 (public.is_admin() or (author_id=auth.uid() and public.is_approved_director() and status='pending'));
grant select on public.content to anon, authenticated;
grant insert,update,delete on public.content to authenticated;
-- After creating your account in Authentication > Users, run this separately:
-- update public.profiles set role='admin' where id=(select id from auth.users where email='YOUR_ADMIN_EMAIL');

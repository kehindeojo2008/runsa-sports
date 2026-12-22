-- Run in Supabase SQL Editor after the existing portal migration.
-- Preserve fixture timing fields in director submissions.
create or replace function public.sanitize_director_data(input_data jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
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
  'homeLogo','awayLogo','home','away','homeScore','awayScore','time','endTime','startAt','endAt','event','first','firstMark','second','secondMark','third','thirdMark','notes'
 ]);
 return safe_data;
end; $$;


-- Require a valid end time for new director fixtures and track events.
create or replace function public.validate_director_event_slot(input_kind text,input_data jsonb) returns void
language plpgsql immutable set search_path = '' as $$
begin
 if input_kind in ('fixtures','track_fixtures') and (
   coalesce(input_data->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or
   coalesce(input_data->>'time','') !~ '^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$' or
   coalesce(input_data->>'endTime','') !~ '^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$' or
   coalesce(input_data->>'endTime','') <= coalesce(input_data->>'time','') or
   coalesce(btrim(input_data->>'venue'),'') = ''
 ) then
  raise exception 'Choose a valid date, start time, later end time, and venue';
 end if;
end; $$;

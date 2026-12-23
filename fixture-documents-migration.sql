-- Run in Supabase SQL Editor as project owner.
begin;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('fixture-documents','fixture-documents',false,10485760,array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv','text/plain','application/octet-stream'])
on conflict (id) do nothing;
drop policy if exists fixture_docs_insert on storage.objects;
create policy fixture_docs_insert on storage.objects for insert to authenticated
with check (bucket_id='fixture-documents' and public.is_approved_director() and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists fixture_docs_read on storage.objects;
create policy fixture_docs_read on storage.objects for select to authenticated
using (bucket_id='fixture-documents' and (public.is_admin() or (public.is_approved_director() and (storage.foldername(name))[1]=auth.uid()::text)));
commit;
-- Allow document metadata to survive director submission and editing.
create or replace function public.sanitize_director_data(input_data jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare safe_data jsonb;
begin
 if jsonb_typeof(input_data) <> 'object' then raise exception 'Submission data must be an object'; end if;
 if exists(select 1 from jsonb_each(input_data) where jsonb_typeof(value) <> 'string') then raise exception 'Submission fields must be text'; end if;
 if exists(select 1 from jsonb_each(input_data) where key in ('image','homeLogo','awayLogo') and value #>> '{}' <> '' and not ((value #>> '{}') ~ '^https://[A-Za-z0-9./_%?=&:#-]+$' or (value #>> '{}') ~ '^data:image/webp;base64,[A-Za-z0-9+/=]+$')) then raise exception 'Invalid image'; end if;
 if exists(select 1 from jsonb_each(input_data) where key in ('homeScore','awayScore') and value #>> '{}' !~ '^[0-9]+$') then raise exception 'Scores must be non-negative whole numbers'; end if;
 select coalesce(jsonb_object_agg(key,case when key in ('documentPath','documentName','image','homeLogo','awayLogo') then value else to_jsonb(replace(replace(replace(replace(replace(value #>> '{}','&','&amp;'),'<','&lt;'),'>','&gt;'),'"','&quot;'),chr(39),'&#39;')) end),'{}'::jsonb)
 into safe_data from jsonb_each(input_data)
 where key = any(array['title','category','date','summary','content','image','homeTeam','awayTeam','venue','sport','matchup','caption','status','createdAt','homeLogo','awayLogo','home','away','homeScore','awayScore','time','endTime','startAt','endAt','event','first','firstMark','second','secondMark','third','thirdMark','notes','documentPath','documentName']);
 if safe_data ? 'documentPath' and coalesce(safe_data->>'documentPath','') !~ ('^'||auth.uid()::text||'/[a-f0-9-]+\.(pdf|doc|docx|xls|xlsx|csv|txt)$') then raise exception 'Invalid document path'; end if;
 return safe_data;
end; $$;

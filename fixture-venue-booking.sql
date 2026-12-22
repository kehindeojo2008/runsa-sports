-- Run in Supabase SQL Editor after director-fixtures-results-migration.sql.
-- Reserve overlapping slots for pending and published fixtures, including track fixtures.
-- Existing conflicts are not retroactively removed.
create or replace function public.prevent_fixture_slot_conflict()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
 v text; d text; t text; e text; conflict_id text;
begin
 if new.kind not in ('fixtures','track_fixtures') or new.status not in ('pending','published') then return new; end if;
 v := lower(regexp_replace(btrim(coalesce(new.data->>'venue','')), '[[:space:]]+', ' ', 'g'));
 d := coalesce(new.data->>'date','');
 t := coalesce(new.data->>'time','');
 e := coalesce(new.data->>'endTime','');
 if v='' or d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or t !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or e !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or e<=t then
  raise exception 'Choose a venue, date, start time and later end time.';
 end if;
 -- Serialize writes for this venue and date, including simultaneous submissions.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(d || '|' || v, 0));
 select c.id::text into conflict_id from public.content c
 where c.id is distinct from new.id and c.kind in ('fixtures','track_fixtures')
 and c.status in ('pending','published') and c.data->>'date'=d
 and lower(regexp_replace(btrim(coalesce(c.data->>'venue','')), '[[:space:]]+', ' ', 'g'))=v
 and coalesce(c.data->>'time','') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 and coalesce(c.data->>'endTime','') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 and c.data->>'time' < e and c.data->>'endTime' > t limit 1;
 if conflict_id is not null then
  raise exception 'This venue is already booked for an overlapping time on this date. Choose another time or venue.';
 end if;
 return new;
end; $$;
drop trigger if exists prevent_fixture_slot_conflict on public.content;
create trigger prevent_fixture_slot_conflict before insert or update on public.content
for each row execute function public.prevent_fixture_slot_conflict();

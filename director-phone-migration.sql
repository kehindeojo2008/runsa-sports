-- Run in Supabase SQL Editor before accepting new registrations.
alter table public.profiles add column if not exists phone text;
create or replace function public.new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 insert into public.profiles(id,email,full_name,department,phone)
 values(new.id,new.email,new.raw_user_meta_data->>'full_name',new.raw_user_meta_data->>'department',new.raw_user_meta_data->>'phone');
 return new;
end; $$;

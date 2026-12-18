-- One-time account changes. Run AFTER 002_roles.sql, in Supabase SQL Editor.
-- 1) vladan.petrovic@kwserbia.com becomes admin
-- 2) every search of stankovskidario9@gmail.com moves to vladan
-- 3) the stankovskidario9@gmail.com account is deleted (cannot be undone)

do $$
declare
  admin_id uuid := (select id from auth.users where email = 'vladan.petrovic@kwserbia.com');
  old_id uuid := (select id from auth.users where email = 'stankovskidario9@gmail.com');
begin
  if admin_id is null then
    raise exception 'Create vladan.petrovic@kwserbia.com first (Authentication -> Users -> Add user)';
  end if;

  update public.profiles set role = 'admin', blocked = false where id = admin_id;

  if old_id is not null then
    update public.searches set user_id = admin_id where user_id = old_id;
    update public.scrape_runs set user_id = admin_id where user_id = old_id;
    update public.properties set user_id = admin_id where user_id = old_id;
    delete from auth.users where id = old_id;
  end if;
end $$;

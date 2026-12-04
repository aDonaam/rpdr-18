-- Read-only administrative queries. Run in the Supabase SQL editor.
-- Counts only. No PIN values, hashes, usernames, or tokens are returned.
begin transaction read only;

select count(*) as total,
       count(*) filter (where pin_scheme = 'legacy') as awaiting_sign_in,
       count(*) filter (where pin_scheme = 'argon2id') as converted
from public.users;

select scope, count(*) filter (where expires_at > now()) as active_buckets
from rr_private.login_attempts group by scope order by scope;

select count(*) as sessions from rr_private.sessions;

select enabled as authentication_enabled from rr_private.rollout;

commit;

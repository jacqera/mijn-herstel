create table public.herstel_activation (
  digest text primary key,
  claimed_at timestamptz,
  user_id uuid references auth.users(id) on delete set null
);
alter table public.herstel_activation enable row level security;
revoke all on public.herstel_activation from public,anon,authenticated;
grant select,insert,update,delete on public.herstel_activation to service_role;

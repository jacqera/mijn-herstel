create table public.herstel_entries (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('check','exercise','preferences')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) < 16000 and not payload ? 'note'),
  primary key (user_id,id)
);
create table public.herstel_push (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null check (length(endpoint) between 20 and 2048),
  subscription jsonb not null check (octet_length(subscription::text) < 3000),
  schedule jsonb not null check (octet_length(schedule::text) < 3000),
  primary key (user_id,endpoint)
);
create table public.herstel_delivery (
  user_id uuid not null,
  endpoint text not null,
  slot text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id,endpoint,slot),
  foreign key (user_id,endpoint) references public.herstel_push(user_id,endpoint) on delete cascade
);
alter table public.herstel_entries enable row level security;
alter table public.herstel_push enable row level security;
alter table public.herstel_delivery enable row level security;
revoke all on public.herstel_entries,public.herstel_push,public.herstel_delivery from public,anon,authenticated;
grant select,insert,update,delete on public.herstel_entries,public.herstel_push to authenticated;
grant select,insert,update,delete on public.herstel_entries,public.herstel_push,public.herstel_delivery to service_role;
create policy entries_owner on public.herstel_entries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy push_owner on public.herstel_push for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists supabase_vault with schema vault;
create or replace function public.herstel_push_secrets()
returns jsonb language sql security invoker set search_path = ''
as $$
  select jsonb_object_agg(name, decrypted_secret) from vault.decrypted_secrets
    where name in ('herstel_cron_token','herstel_vapid_private','herstel_vapid_public');
$$;
grant usage on schema vault to service_role;
grant select on vault.decrypted_secrets to service_role;
revoke all on function public.herstel_push_secrets() from public,anon,authenticated;
grant execute on function public.herstel_push_secrets() to service_role;

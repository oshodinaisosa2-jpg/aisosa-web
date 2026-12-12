create table if not exists public.coinbase_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  api_key_id text not null check (api_key_id ~ '^organizations/[^/]+/apiKeys/[^/]+$'),
  secret_ciphertext text not null,
  secret_iv text not null,
  updated_at timestamptz not null default now()
);

alter table public.coinbase_connections enable row level security;
revoke all on table public.coinbase_connections from public, anon, authenticated;
grant all on table public.coinbase_connections to service_role;

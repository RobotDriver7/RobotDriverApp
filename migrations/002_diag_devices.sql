create table if not exists diag_devices (
  install_id text primary key,
  key_hash text not null,
  unlocked_at timestamptz not null default now()
);

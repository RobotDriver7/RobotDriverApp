create table if not exists diag_events (
  id bigserial primary key,
  received_at timestamptz not null default now(),
  install_id text not null,
  device_name text,
  kind text not null,
  payload jsonb not null
);

create index if not exists diag_events_install_received
  on diag_events (install_id, received_at);

create index if not exists diag_events_device_received
  on diag_events (device_name, received_at);

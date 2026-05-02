create table if not exists sessions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  initial_requirement text not null,
  state_json text not null,
  latest_report text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_sessions_user_updated on sessions(user_id, updated_at desc);

create table if not exists messages (
  id bigint generated always as identity primary key,
  session_id bigint not null references sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  kind text,
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_session_id on messages(session_id, id);
create index if not exists idx_messages_user_created on messages(user_id, created_at desc);

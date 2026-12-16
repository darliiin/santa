create extension if not exists pgcrypto with schema extensions;

-- Одна игра на организатора. Состав участников блокируется после жеребьёвки.
create table public.games (
  id uuid primary key default extensions.gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  status text not null default 'setup' check (status in ('setup', 'drawn', 'closed')),
  draw_version integer not null default 0 check (draw_version >= 0),
  drawn_at timestamptz,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint games_one_per_organizer unique (created_by)
);

create table public.participants (
  id uuid primary key default extensions.gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  contact text check (contact is null or char_length(contact) between 1 and 120),
  token_hash text not null,
  token_cipher text not null,
  created_at timestamptz not null default now(),
  constraint participants_token_hash_unique unique (game_id, token_hash)
);

create table public.exclusions (
  id uuid primary key default extensions.gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  giver_id uuid not null references public.participants(id) on delete cascade,
  receiver_id uuid not null references public.participants(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint exclusions_no_self check (giver_id <> receiver_id),
  constraint exclusions_unique unique (game_id, giver_id, receiver_id)
);

create table public.assignments (
  id uuid primary key default extensions.gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  draw_version integer not null check (draw_version > 0),
  giver_id uuid not null references public.participants(id) on delete cascade,
  receiver_id uuid not null references public.participants(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint assignments_giver_unique unique (game_id, draw_version, giver_id),
  constraint assignments_receiver_unique unique (game_id, draw_version, receiver_id),
  constraint assignments_no_self check (giver_id <> receiver_id)
);

create table public.participant_events (
  id uuid primary key default extensions.gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  draw_version integer not null check (draw_version >= 0),
  participant_id uuid not null references public.participants(id) on delete cascade,
  event_type text not null check (event_type in ('link_opened', 'recipient_viewed')),
  created_at timestamptz not null default now(),
  constraint participant_events_unique
    unique (game_id, draw_version, participant_id, event_type)
);

create index participants_game_id_idx on public.participants (game_id, created_at);
create index exclusions_game_id_idx on public.exclusions (game_id, giver_id, receiver_id);
create index assignments_current_idx on public.assignments (game_id, draw_version, giver_id);
create index assignments_receiver_idx on public.assignments (game_id, draw_version, receiver_id);
create index participant_events_current_idx
  on public.participant_events (game_id, draw_version, participant_id, event_type);

-- Клиент никогда не обращается к этим таблицам напрямую: только через Edge Functions
-- с сервисным ключом. Политики намеренно не создаются.
alter table public.games enable row level security;
alter table public.participants enable row level security;
alter table public.exclusions enable row level security;
alter table public.assignments enable row level security;
alter table public.participant_events enable row level security;

create or replace function public.record_participant_event(
  p_game_id uuid,
  p_participant_id uuid,
  p_event_type text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draw_version integer;
begin
  select draw_version into v_draw_version
  from public.games
  where id = p_game_id;

  if not found then
    raise exception 'Игра не найдена';
  end if;

  if not exists (
    select 1
    from public.participants
    where id = p_participant_id
      and game_id = p_game_id
  ) then
    raise exception 'Участник не найден';
  end if;

  insert into public.participant_events (
    game_id,
    draw_version,
    participant_id,
    event_type
  )
  values (
    p_game_id,
    v_draw_version,
    p_participant_id,
    p_event_type
  )
  on conflict (game_id, draw_version, participant_id, event_type) do nothing;
end;
$$;

create or replace function public.apply_draw(
  p_game_id uuid,
  p_pairs jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.games%rowtype;
  v_pair record;
  v_participant_count integer;
  v_pair_count integer;
  v_giver_count integer;
  v_receiver_count integer;
  v_draw_version integer;
begin
  select * into v_game
  from public.games
  where id = p_game_id
  for update;

  if not found then
    raise exception 'Игра не найдена';
  end if;

  if v_game.status = 'closed' then
    raise exception 'Игра закрыта';
  end if;

  select count(*) into v_participant_count
  from public.participants
  where game_id = p_game_id;

  if v_participant_count < 3 then
    raise exception 'Для жеребьёвки нужно минимум 3 участника';
  end if;

  select
    count(*),
    count(distinct giver_id),
    count(distinct receiver_id)
  into v_pair_count, v_giver_count, v_receiver_count
  from (
    select
      (pair.value ->> 'giverId')::uuid as giver_id,
      (pair.value ->> 'receiverId')::uuid as receiver_id
    from jsonb_array_elements(p_pairs) as pair(value)
  ) pairs;

  if v_pair_count <> v_participant_count
    or v_giver_count <> v_participant_count
    or v_receiver_count <> v_participant_count then
    raise exception 'Некорректное распределение: каждый участник должен встречаться ровно один раз';
  end if;

  for v_pair in
    select
      (pair.value ->> 'giverId')::uuid as giver_id,
      (pair.value ->> 'receiverId')::uuid as receiver_id
    from jsonb_array_elements(p_pairs) as pair(value)
  loop
    if v_pair.giver_id is null or v_pair.receiver_id is null then
      raise exception 'Некорректный формат распределения';
    end if;

    if v_pair.giver_id = v_pair.receiver_id then
      raise exception 'Участник не может дарить подарок самому себе';
    end if;

    if not exists (
      select 1 from public.participants
      where game_id = p_game_id and id = v_pair.giver_id
    ) or not exists (
      select 1 from public.participants
      where game_id = p_game_id and id = v_pair.receiver_id
    ) then
      raise exception 'В распределении есть неизвестный участник';
    end if;

    if exists (
      select 1 from public.exclusions
      where game_id = p_game_id
        and giver_id = v_pair.giver_id
        and receiver_id = v_pair.receiver_id
    ) then
      raise exception 'Распределение нарушает заданные исключения';
    end if;
  end loop;

  update public.games
  set
    draw_version = draw_version + 1,
    status = 'drawn',
    drawn_at = now()
  where id = p_game_id
  returning draw_version into v_draw_version;

  insert into public.assignments (
    id,
    game_id,
    draw_version,
    giver_id,
    receiver_id
  )
  select
    extensions.gen_random_uuid(),
    p_game_id,
    v_draw_version,
    (pair.value ->> 'giverId')::uuid,
    (pair.value ->> 'receiverId')::uuid
  from jsonb_array_elements(p_pairs) as pair(value);
end;
$$;

create or replace function public.reset_game(
  p_game_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.games%rowtype;
begin
  select * into v_game
  from public.games
  where id = p_game_id
  for update;

  if not found then
    raise exception 'Игра не найдена';
  end if;

  if v_game.status = 'closed' then
    raise exception 'Игра закрыта';
  end if;

  -- История прошлых версий остается в assignments и participant_events,
  -- но текущей становится новая пустая версия.
  update public.games
  set
    status = 'setup',
    draw_version = draw_version + 1,
    drawn_at = null
  where id = p_game_id;
end;
$$;

revoke all on function public.record_participant_event(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.apply_draw(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.reset_game(uuid) from public, anon, authenticated;

grant execute on function public.record_participant_event(uuid, uuid, text) to service_role;
grant execute on function public.apply_draw(uuid, jsonb) to service_role;
grant execute on function public.reset_game(uuid) to service_role;

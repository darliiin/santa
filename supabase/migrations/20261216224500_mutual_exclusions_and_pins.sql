-- Фиксированные пары: организатор жёстко задаёт «А дарит Б»,
-- жеребьёвка сохраняет такие пары и раздаёт остальных вокруг них.
create table public.pinned_assignments (
  id uuid primary key default extensions.gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  giver_id uuid not null references public.participants(id) on delete cascade,
  receiver_id uuid not null references public.participants(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint pinned_assignments_no_self check (giver_id <> receiver_id),
  constraint pinned_assignments_one_giver unique (game_id, giver_id),
  constraint pinned_assignments_one_receiver unique (game_id, receiver_id)
);

create index pinned_assignments_game_id_idx on public.pinned_assignments(game_id);

grant select, insert, update, delete on public.pinned_assignments to service_role;

-- apply_draw теперь принимает фиксированные пары и проверяет:
-- исключения действуют в обе стороны, пины не нарушают исключения,
-- каждый пин обязан присутствовать в итоговом распределении.
drop function public.apply_draw(uuid, jsonb);

create or replace function public.apply_draw(
  p_game_id uuid,
  p_pairs jsonb,
  p_pins jsonb default '[]'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.games%rowtype;
  v_pair record;
  v_pin record;
  v_participant_count integer;
  v_pair_count integer;
  v_giver_count integer;
  v_receiver_count integer;
  v_draw_version integer;
  v_pin_count integer;
  v_pin_giver_count integer;
  v_pin_receiver_count integer;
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
  into v_pin_count, v_pin_giver_count, v_pin_receiver_count
  from (
    select
      (pin.value ->> 'giverId')::uuid as giver_id,
      (pin.value ->> 'receiverId')::uuid as receiver_id
    from jsonb_array_elements(coalesce(p_pins, '[]'::jsonb)) as pin(value)
  ) pins;

  if v_pin_giver_count <> v_pin_count or v_pin_receiver_count <> v_pin_count then
    raise exception 'Некорректные фиксированные пары: участник повторяется';
  end if;

  for v_pin in
    select
      (pin.value ->> 'giverId')::uuid as giver_id,
      (pin.value ->> 'receiverId')::uuid as receiver_id
    from jsonb_array_elements(coalesce(p_pins, '[]'::jsonb)) as pin(value)
  loop
    if v_pin.giver_id is null or v_pin.receiver_id is null then
      raise exception 'Некорректный формат фиксированных пар';
    end if;

    if v_pin.giver_id = v_pin.receiver_id then
      raise exception 'Участник не может дарить подарок самому себе';
    end if;

    if not exists (
      select 1 from public.participants
      where game_id = p_game_id and id = v_pin.giver_id
    ) or not exists (
      select 1 from public.participants
      where game_id = p_game_id and id = v_pin.receiver_id
    ) then
      raise exception 'В фиксированных парах есть неизвестный участник';
    end if;

    -- Исключения действуют в обе стороны.
    if exists (
      select 1 from public.exclusions
      where game_id = p_game_id
        and (
          (giver_id = v_pin.giver_id and receiver_id = v_pin.receiver_id)
          or (giver_id = v_pin.receiver_id and receiver_id = v_pin.giver_id)
        )
    ) then
      raise exception 'Фиксированная пара нарушает заданные исключения';
    end if;

    -- Каждая фиксированная пара обязана присутствовать в распределении.
    if not exists (
      select 1
      from jsonb_array_elements(p_pairs) as pair(value)
      where (pair.value ->> 'giverId')::uuid = v_pin.giver_id
        and (pair.value ->> 'receiverId')::uuid = v_pin.receiver_id
    ) then
      raise exception 'Распределение не содержит зафиксированную пару';
    end if;
  end loop;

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

    -- Исключения действуют в обе стороны.
    if exists (
      select 1 from public.exclusions
      where game_id = p_game_id
        and (
          (giver_id = v_pair.giver_id and receiver_id = v_pair.receiver_id)
          or (giver_id = v_pair.receiver_id and receiver_id = v_pair.giver_id)
        )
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

revoke all on function public.apply_draw(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.apply_draw(uuid, jsonb, jsonb) to service_role;

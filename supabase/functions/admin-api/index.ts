import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'

import {
  assignmentsToPairs,
  drawSecretSanta,
} from '../_shared/draw.ts'
import {
  decryptToken,
  encryptToken,
  generateToken,
  hashToken,
} from '../_shared/crypto.ts'
import {
  asOptionalString,
  asString,
  errorMessage,
  handleOptions,
  jsonResponse,
  readJson,
} from '../_shared/http.ts'
import {
  createServiceClient,
  requireUser,
} from '../_shared/supabase.ts'

type GameStatus = 'setup' | 'drawn' | 'closed'

interface GameRow {
  id: string
  name: string
  status: GameStatus
  draw_version: number
  drawn_at: string | null
  created_by: string
  created_at: string
}

interface ParticipantRow {
  id: string
  game_id: string
  name: string
  contact: string | null
  token_hash: string
  token_cipher: string
  created_at: string
}

interface ExclusionRow {
  id: string
  game_id: string
  giver_id: string
  receiver_id: string
}

interface AssignmentRow {
  id: string
  game_id: string
  draw_version: number
  giver_id: string
  receiver_id: string
}

interface EventRow {
  participant_id: string
  event_type: 'link_opened' | 'recipient_viewed'
}

function toGame(row: GameRow) {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    drawVersion: row.draw_version,
    drawnAt: row.drawn_at,
    createdAt: row.created_at,
  }
}

function asUuid(value: unknown, field: string): string {
  const normalized = asString(value, field, 64)
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(normalized)) {
    throw new Error(`Поле ${field} должно быть UUID`)
  }
  return normalized
}

async function getGameById(
  service: SupabaseClient,
  gameId: string,
): Promise<GameRow> {
  const { data, error } = await service
    .from('games')
    .select('*')
    .eq('id', gameId)
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }
  if (!data) {
    throw new Error('Игра не найдена')
  }
  return data as GameRow
}

async function getOrCreateGame(
  service: SupabaseClient,
  userId: string,
): Promise<GameRow> {
  const existing = await service
    .from('games')
    .select('*')
    .eq('created_by', userId)
    .limit(1)
    .maybeSingle()

  if (existing.error) {
    throw new Error(existing.error.message)
  }
  if (existing.data) {
    return existing.data as GameRow
  }

  const inserted = await service
    .from('games')
    .insert({
      name: `Тайный Санта ${new Date().getFullYear()}`,
      created_by: userId,
    })
    .select('*')
    .single()

  if (inserted.error) {
    // При параллельном первом входе уникальный индекс оставляет одну игру.
    if (inserted.error.code === '23505') {
      const retry = await service
        .from('games')
        .select('*')
        .eq('created_by', userId)
        .limit(1)
        .maybeSingle()
      if (retry.error) {
        throw new Error(retry.error.message)
      }
      if (retry.data) {
        return retry.data as GameRow
      }
    }
    throw new Error(inserted.error.message)
  }

  return inserted.data as GameRow
}

function assertCanEdit(game: GameRow): void {
  if (game.status !== 'setup') {
    throw new Error('После жеребьёвки изменения заблокированы. Сначала сбросьте результат.')
  }
}

async function buildAdminState(
  service: SupabaseClient,
  game: GameRow,
): Promise<Record<string, unknown>> {
  const [participantsResult, exclusionsResult, assignmentsResult, eventsResult, pinsResult] =
    await Promise.all([
      service
        .from('participants')
        .select('id,game_id,name,contact,token_hash,token_cipher,created_at')
        .eq('game_id', game.id)
        .order('created_at', { ascending: true }),
      service
        .from('exclusions')
        .select('id,game_id,giver_id,receiver_id')
        .eq('game_id', game.id)
        .order('created_at', { ascending: true }),
      service
        .from('assignments')
        .select('id,game_id,draw_version,giver_id,receiver_id')
        .eq('game_id', game.id)
        .eq('draw_version', game.draw_version),
      service
        .from('participant_events')
        .select('participant_id,event_type')
        .eq('game_id', game.id)
        .eq('draw_version', game.draw_version),
      service
        .from('pinned_assignments')
        .select('id,game_id,giver_id,receiver_id')
        .eq('game_id', game.id)
        .order('created_at', { ascending: true }),
    ])

  const failedResult = [participantsResult, exclusionsResult, assignmentsResult, eventsResult, pinsResult]
    .find((result) => result.error)
  if (failedResult?.error) {
    throw new Error(failedResult.error.message)
  }

  const participantRows = (participantsResult.data ?? []) as ParticipantRow[]
  const exclusionRows = (exclusionsResult.data ?? []) as ExclusionRow[]
  const assignmentRows = (assignmentsResult.data ?? []) as AssignmentRow[]
  const eventRows = (eventsResult.data ?? []) as EventRow[]
  const pinRows = (pinsResult.data ?? []) as Array<{
    id: string
    giver_id: string
    receiver_id: string
  }>

  const participants = await Promise.all(
    participantRows.map(async (participant) => ({
      id: participant.id,
      name: participant.name,
      contact: participant.contact,
      token: await decryptToken(participant.token_cipher),
    })),
  )
  const participantNames = new Map(participants.map((participant) => [participant.id, participant.name]))
  const eventKeys = new Set(eventRows.map((event) => `${event.participant_id}:${event.event_type}`))

  const assignments = assignmentRows.flatMap((assignment) => {
    const giverName = participantNames.get(assignment.giver_id)
    const receiverName = participantNames.get(assignment.receiver_id)
    if (!giverName || !receiverName) {
      return []
    }
    return [
      {
        id: assignment.id,
        giverId: assignment.giver_id,
        giverName,
        receiverId: assignment.receiver_id,
        receiverName,
      },
    ]
  })
  const participantStatuses = participants.map((participant) => ({
    participantId: participant.id,
    linkOpened: eventKeys.has(`${participant.id}:link_opened`),
    recipientViewed: eventKeys.has(`${participant.id}:recipient_viewed`),
  }))
  const uniqueEventParticipants = (eventType: EventRow['event_type']): number =>
    new Set(
      eventRows
        .filter((event) => event.event_type === eventType)
        .map((event) => event.participant_id),
    ).size

  return {
    game: toGame(game),
    participants,
    exclusions: exclusionRows.map((exclusion) => ({
      id: exclusion.id,
      giverId: exclusion.giver_id,
      receiverId: exclusion.receiver_id,
    })),
    pins: pinRows.map((pin) => ({
      id: pin.id,
      giverId: pin.giver_id,
      receiverId: pin.receiver_id,
    })),
    assignments,
    participantStatuses,
    stats: {
      totalParticipants: participants.length,
      assigned: assignments.length,
      linksOpened: uniqueEventParticipants('link_opened'),
      recipientsViewed: uniqueEventParticipants('recipient_viewed'),
    },
  }
}

async function addParticipant(
  service: SupabaseClient,
  game: GameRow,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  assertCanEdit(game)
  const name = asString(body.name, 'name', 80)
  const contact = asOptionalString(body.contact, 'contact', 120)
  const token = generateToken()

  const inserted = await service
    .from('participants')
    .insert({
      game_id: game.id,
      name,
      contact,
      token_hash: await hashToken(token),
      token_cipher: await encryptToken(token),
    })
    .select('id,game_id,name,contact,token_hash,token_cipher,created_at')
    .single()

  if (inserted.error) {
    throw new Error(inserted.error.message)
  }

  return await buildAdminState(service, game)
}

async function removeParticipant(
  service: SupabaseClient,
  game: GameRow,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  assertCanEdit(game)
  const participantId = asUuid(body.participantId, 'participantId')

  const removed = await service
    .from('participants')
    .delete()
    .eq('game_id', game.id)
    .eq('id', participantId)
    .select('id')
    .maybeSingle()

  if (removed.error) {
    throw new Error(removed.error.message)
  }
  if (!removed.data) {
    throw new Error('Участник не найден')
  }

  return await buildAdminState(service, game)
}

async function addExclusion(
  service: SupabaseClient,
  game: GameRow,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  assertCanEdit(game)
  const giverId = asUuid(body.giverId, 'giverId')
  const receiverId = asUuid(body.receiverId, 'receiverId')

  if (giverId === receiverId) {
    throw new Error('Нельзя добавить исключение на самого себя')
  }

  const [giver, receiver, duplicate, conflictingPin] = await Promise.all([
    service
      .from('participants')
      .select('id')
      .eq('game_id', game.id)
      .eq('id', giverId)
      .maybeSingle(),
    service
      .from('participants')
      .select('id')
      .eq('game_id', game.id)
      .eq('id', receiverId)
      .maybeSingle(),
    service
      .from('exclusions')
      .select('id')
      .eq('game_id', game.id)
      .or(
        `and(giver_id.eq.${giverId},receiver_id.eq.${receiverId}),` +
          `and(giver_id.eq.${receiverId},receiver_id.eq.${giverId})`,
      )
      .maybeSingle(),
    service
      .from('pinned_assignments')
      .select('id')
      .eq('game_id', game.id)
      .or(
        `and(giver_id.eq.${giverId},receiver_id.eq.${receiverId}),` +
          `and(giver_id.eq.${receiverId},receiver_id.eq.${giverId})`,
      )
      .maybeSingle(),
  ])

  if (giver.error || receiver.error || duplicate.error || conflictingPin.error) {
    throw new Error(
      giver.error?.message ??
        receiver.error?.message ??
        duplicate.error?.message ??
        conflictingPin.error?.message,
    )
  }
  if (!giver.data || !receiver.data) {
    throw new Error('Выберите двух участников')
  }
  if (duplicate.data) {
    throw new Error('Такое исключение уже добавлено: оно действует в обе стороны')
  }
  if (conflictingPin.data) {
    throw new Error('Эта пара зафиксирована: сначала удалите фиксированную пару')
  }

  const inserted = await service
    .from('exclusions')
    .insert({ game_id: game.id, giver_id: giverId, receiver_id: receiverId })
    .select('id')
    .single()

  if (inserted.error) {
    throw new Error(inserted.error.message)
  }

  return await buildAdminState(service, game)
}

async function removeExclusion(
  service: SupabaseClient,
  game: GameRow,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  assertCanEdit(game)
  const exclusionId = asUuid(body.exclusionId, 'exclusionId')

  const removed = await service
    .from('exclusions')
    .delete()
    .eq('game_id', game.id)
    .eq('id', exclusionId)
    .select('id')
    .maybeSingle()

  if (removed.error) {
    throw new Error(removed.error.message)
  }
  if (!removed.data) {
    throw new Error('Исключение не найдено')
  }

  return await buildAdminState(service, game)
}

async function addPinnedPair(
  service: SupabaseClient,
  game: GameRow,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  assertCanEdit(game)
  const giverId = asUuid(body.giverId, 'giverId')
  const receiverId = asUuid(body.receiverId, 'receiverId')

  if (giverId === receiverId) {
    throw new Error('Нельзя зафиксировать пару с самим собой')
  }

  const [giver, receiver, excluded, giverBusy, receiverBusy] = await Promise.all([
    service
      .from('participants')
      .select('id,name')
      .eq('game_id', game.id)
      .eq('id', giverId)
      .maybeSingle(),
    service
      .from('participants')
      .select('id,name')
      .eq('game_id', game.id)
      .eq('id', receiverId)
      .maybeSingle(),
    service
      .from('exclusions')
      .select('id')
      .eq('game_id', game.id)
      .or(
        `and(giver_id.eq.${giverId},receiver_id.eq.${receiverId}),` +
          `and(giver_id.eq.${receiverId},receiver_id.eq.${giverId})`,
      )
      .maybeSingle(),
    service
      .from('pinned_assignments')
      .select('id')
      .eq('game_id', game.id)
      .eq('giver_id', giverId)
      .maybeSingle(),
    service
      .from('pinned_assignments')
      .select('id')
      .eq('game_id', game.id)
      .eq('receiver_id', receiverId)
      .maybeSingle(),
  ])

  for (const result of [giver, receiver, excluded, giverBusy, receiverBusy]) {
    if (result.error) {
      throw new Error(result.error.message)
    }
  }
  if (!giver.data || !receiver.data) {
    throw new Error('Выберите двух участников')
  }
  if (excluded.data) {
    throw new Error('Пара нарушает исключение: эти участники не дарят друг другу')
  }
  if (giverBusy.data) {
    throw new Error(`${(giver.data as { name: string }).name} уже зафиксирован(а) как даритель`)
  }
  if (receiverBusy.data) {
    throw new Error(`${(receiver.data as { name: string }).name} уже зафиксирован(а) как получатель`)
  }

  const inserted = await service
    .from('pinned_assignments')
    .insert({ game_id: game.id, giver_id: giverId, receiver_id: receiverId })
    .select('id')
    .single()

  if (inserted.error) {
    throw new Error(inserted.error.message)
  }

  return await buildAdminState(service, game)
}

async function removePinnedPair(
  service: SupabaseClient,
  game: GameRow,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  assertCanEdit(game)
  const pinId = asUuid(body.pinId, 'pinId')

  const removed = await service
    .from('pinned_assignments')
    .delete()
    .eq('game_id', game.id)
    .eq('id', pinId)
    .select('id')
    .maybeSingle()

  if (removed.error) {
    throw new Error(removed.error.message)
  }
  if (!removed.data) {
    throw new Error('Фиксированная пара не найдена')
  }

  return await buildAdminState(service, game)
}

async function runDraw(
  service: SupabaseClient,
  game: GameRow,
): Promise<Record<string, unknown>> {
  if (game.status === 'closed') {
    throw new Error('Игра закрыта')
  }

  const [participantsResult, exclusionsResult, pinsResult] = await Promise.all([
    service
      .from('participants')
      .select('id')
      .eq('game_id', game.id),
    service
      .from('exclusions')
      .select('giver_id,receiver_id')
      .eq('game_id', game.id),
    service
      .from('pinned_assignments')
      .select('giver_id,receiver_id')
      .eq('game_id', game.id),
  ])

  if (participantsResult.error || exclusionsResult.error || pinsResult.error) {
    throw new Error(
      participantsResult.error?.message ??
        exclusionsResult.error?.message ??
        pinsResult.error?.message,
    )
  }

  const participantRows = (participantsResult.data ?? []) as Array<{ id: string }>
  if (participantRows.length < 3) {
    throw new Error('Для жеребьёвки нужно минимум 3 участника')
  }

  const participantIds = participantRows.map((participant) => participant.id)
  const exclusionPairs = ((exclusionsResult.data ?? []) as Array<{
    giver_id: string
    receiver_id: string
  }>).map((exclusion) => [exclusion.giver_id, exclusion.receiver_id] as const)
  const pinPairs = ((pinsResult.data ?? []) as Array<{
    giver_id: string
    receiver_id: string
  }>).map((pin) => [pin.giver_id, pin.receiver_id] as const)
  const result = drawSecretSanta(participantIds, exclusionPairs, pinPairs)
  const pairs = assignmentsToPairs(result)

  const applied = await service.rpc('apply_draw', {
    p_game_id: game.id,
    p_pairs: pairs,
    p_pins: pinPairs.map(([giverId, receiverId]) => ({ giverId, receiverId })),
  })
  if (applied.error) {
    throw new Error(applied.error.message)
  }

  return await buildAdminState(service, await getGameById(service, game.id))
}

async function resetDraw(
  service: SupabaseClient,
  game: GameRow,
): Promise<Record<string, unknown>> {
  const reset = await service.rpc('reset_game', { p_game_id: game.id })
  if (reset.error) {
    throw new Error(reset.error.message)
  }
  return await buildAdminState(service, await getGameById(service, game.id))
}

/**
 * Точечная замена: участнику G0 подбирается другой получатель путём обмена
 * получателями с одним другим дарителем. Остальные пары не меняются.
 * Подходит только вариант, который проходит все проверки apply_draw
 * (самому себе, исключения в обе стороны, фиксированные пары).
 */
async function swapReceiver(
  service: SupabaseClient,
  game: GameRow,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (game.status !== 'drawn') {
    throw new Error('Жеребьёвка ещё не проведена')
  }
  const giverId = asUuid(body.giverId, 'giverId')

  const [participantsResult, exclusionsResult, pinsResult, assignmentsResult] =
    await Promise.all([
      service
        .from('participants')
        .select('id')
        .eq('game_id', game.id),
      service
        .from('exclusions')
        .select('giver_id,receiver_id')
        .eq('game_id', game.id),
      service
        .from('pinned_assignments')
        .select('giver_id,receiver_id')
        .eq('game_id', game.id),
      service
        .from('assignments')
        .select('giver_id,receiver_id')
        .eq('game_id', game.id)
        .eq('draw_version', game.draw_version),
    ])

  for (const result of [participantsResult, exclusionsResult, pinsResult, assignmentsResult]) {
    if (result.error) {
      throw new Error(result.error.message)
    }
  }

  const participantIds = new Set(
    ((participantsResult.data ?? []) as Array<{ id: string }>).map((row) => row.id),
  )
  const assignmentRows = (assignmentsResult.data ?? []) as Array<{
    giver_id: string
    receiver_id: string
  }>
  const current = assignmentRows.find((assignment) => assignment.giver_id === giverId)
  if (!current) {
    throw new Error('Пара для этого участника не найдена')
  }
  if (!participantIds.has(giverId)) {
    throw new Error('Участник не найден')
  }

  const pinRows = (pinsResult.data ?? []) as Array<{
    giver_id: string
    receiver_id: string
  }>
  const pinnedGivers = new Set(pinRows.map((pin) => pin.giver_id))
  if (pinnedGivers.has(giverId)) {
    throw new Error('Эта пара зафиксирована и не может быть изменена')
  }

  const restricted = new Set<string>()
  for (const exclusion of (exclusionsResult.data ?? []) as Array<{
    giver_id: string
    receiver_id: string
  }>) {
    restricted.add(`${exclusion.giver_id}->${exclusion.receiver_id}`)
    restricted.add(`${exclusion.receiver_id}->${exclusion.giver_id}`)
  }

  const oldReceiver = current.receiver_id
  const isAllowed = (giver: string, receiver: string): boolean =>
    giver !== receiver && !restricted.has(`${giver}->${receiver}`)

  const candidates = assignmentRows
    .filter((assignment) =>
      assignment.giver_id !== giverId && !pinnedGivers.has(assignment.giver_id)
    )
    // Случайный порядок: разные нажатия дают разные варианты.
    .sort(() => Math.random() - 0.5)

  for (const candidate of candidates) {
    const otherGiver = candidate.giver_id
    const otherReceiver = candidate.receiver_id
    if (!isAllowed(giverId, otherReceiver) || !isAllowed(otherGiver, oldReceiver)) {
      continue
    }

    const nextPairs = assignmentRows.map((assignment) => {
      if (assignment.giver_id === giverId) {
        return { giverId: assignment.giver_id, receiverId: otherReceiver }
      }
      if (assignment.giver_id === otherGiver) {
        return { giverId: assignment.giver_id, receiverId: oldReceiver }
      }
      return { giverId: assignment.giver_id, receiverId: assignment.receiver_id }
    })

    // apply_draw заново проверит полноту распределения, исключения и пины.
    const applied = await service.rpc('apply_draw', {
      p_game_id: game.id,
      p_pairs: nextPairs,
      p_pins: pinRows.map((pin) => ({
        giverId: pin.giver_id,
        receiverId: pin.receiver_id,
      })),
    })
    if (applied.error) {
      continue
    }

    return await buildAdminState(service, await getGameById(service, game.id))
  }

  throw new Error(
    'Не нашлось допустимой замены для этой пары. Попробуйте перегенерировать всю жеребьёвку.',
  )
}

async function handleAction(
  userId: string,
  action: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const service = createServiceClient()
  const game = await getOrCreateGame(service, userId)

  switch (action) {
    case 'get-state':
      return await buildAdminState(service, game)
    case 'add-participant':
      return await addParticipant(service, game, body)
    case 'remove-participant':
      return await removeParticipant(service, game, body)
    case 'add-exclusion':
      return await addExclusion(service, game, body)
    case 'remove-exclusion':
      return await removeExclusion(service, game, body)
    case 'add-pin':
      return await addPinnedPair(service, game, body)
    case 'remove-pin':
      return await removePinnedPair(service, game, body)
    case 'run-draw':
      return await runDraw(service, game)
    case 'reset-draw':
      return await resetDraw(service, game)
    case 'swap-receiver':
      return await swapReceiver(service, game, body)
    default:
      throw new Error('Неизвестное действие администратора')
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return handleOptions()
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Метод не поддерживается' }, 405)
  }

  try {
    const body = await readJson(request)
    const action = asString(body.action, 'action', 80)
    const userId = await requireUser(request.headers.get('Authorization'))
    const result = await handleAction(userId, action, body)
    return jsonResponse(result)
  } catch (error) {
    return jsonResponse({ error: errorMessage(error) }, 400)
  }
})

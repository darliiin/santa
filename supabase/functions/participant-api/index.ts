import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'

import { hashToken } from '../_shared/crypto.ts'
import {
  asString,
  errorMessage,
  handleOptions,
  jsonResponse,
  readJson,
} from '../_shared/http.ts'
import { createServiceClient } from '../_shared/supabase.ts'

type GameStatus = 'setup' | 'drawn' | 'closed'

interface GameRow {
  id: string
  name: string
  status: GameStatus
  draw_version: number
  drawn_at: string | null
}

interface ParticipantRow {
  id: string
  game_id: string
  name: string
  token_hash: string
}

interface AssignmentRow {
  receiver_id: string
}

function asToken(value: unknown): string {
  const token = asString(value, 'token', 200)
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    throw new Error('Некорректная персональная ссылка')
  }
  return token.toLowerCase()
}

async function findParticipant(
  service: SupabaseClient,
  rawToken: string,
): Promise<{ participant: ParticipantRow; game: GameRow }> {
  const tokenHash = await hashToken(rawToken)
  const { data: participant, error: participantError } = await service
    .from('participants')
    .select('id,game_id,name,token_hash')
    .eq('token_hash', tokenHash)
    .maybeSingle()

  if (participantError) {
    throw new Error(participantError.message)
  }
  if (!participant) {
    throw new Error('Ссылка не найдена. Проверьте, что адрес скопирован полностью.')
  }

  const { data: game, error: gameError } = await service
    .from('games')
    .select('id,name,status,draw_version,drawn_at')
    .eq('id', (participant as ParticipantRow).game_id)
    .maybeSingle()

  if (gameError) {
    throw new Error(gameError.message)
  }
  if (!game) {
    throw new Error('Игра не найдена')
  }

  return {
    participant: participant as ParticipantRow,
    game: game as GameRow,
  }
}

async function findAssignment(
  service: SupabaseClient,
  game: GameRow,
  participantId: string,
): Promise<AssignmentRow | null> {
  if (game.status !== 'drawn') {
    return null
  }

  const { data, error } = await service
    .from('assignments')
    .select('receiver_id')
    .eq('game_id', game.id)
    .eq('draw_version', game.draw_version)
    .eq('giver_id', participantId)
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }
  return (data as AssignmentRow | null) ?? null
}

async function recordEvent(
  service: SupabaseClient,
  game: GameRow,
  participantId: string,
  eventType: 'link_opened' | 'recipient_viewed',
): Promise<void> {
  const { error } = await service.rpc('record_participant_event', {
    p_game_id: game.id,
    p_participant_id: participantId,
    p_event_type: eventType,
  })
  if (error) {
    throw new Error(error.message)
  }
}

async function hasEvent(
  service: SupabaseClient,
  game: GameRow,
  participantId: string,
  eventType: 'link_opened' | 'recipient_viewed',
): Promise<boolean> {
  const { data, error } = await service
    .from('participant_events')
    .select('id')
    .eq('game_id', game.id)
    .eq('draw_version', game.draw_version)
    .eq('participant_id', participantId)
    .eq('event_type', eventType)
    .limit(1)
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }
  return Boolean(data)
}

async function openLink(
  service: SupabaseClient,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const token = asToken(body.token)
  const { participant, game } = await findParticipant(service, token)
  const assignment = await findAssignment(service, game, participant.id)
  await recordEvent(service, game, participant.id, 'link_opened')
  const revealed = await hasEvent(service, game, participant.id, 'recipient_viewed')

  // Сознательно не отправляем получателя на этапе открытия страницы.
  return {
    participantName: participant.name,
    gameName: game.name,
    status: game.status,
    drawVersion: game.draw_version,
    drawnAt: game.drawn_at,
    hasAssignment: game.status === 'drawn' && Boolean(assignment),
    revealed,
  }
}

async function revealRecipient(
  service: SupabaseClient,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const token = asToken(body.token)
  const { participant, game } = await findParticipant(service, token)

  if (game.status !== 'drawn') {
    throw new Error('Организатор ещё не провёл жеребьёвку')
  }

  const assignment = await findAssignment(service, game, participant.id)
  if (!assignment) {
    throw new Error('Назначение для этой ссылки не найдено')
  }

  const { data: receiver, error: receiverError } = await service
    .from('participants')
    .select('name')
    .eq('game_id', game.id)
    .eq('id', assignment.receiver_id)
    .maybeSingle()

  if (receiverError) {
    throw new Error(receiverError.message)
  }
  if (!receiver) {
    throw new Error('Получатель не найден')
  }

  await recordEvent(service, game, participant.id, 'recipient_viewed')
  return { receiverName: (receiver as { name: string }).name }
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
    const service = createServiceClient()

    switch (action) {
      case 'open':
        return jsonResponse(await openLink(service, body))
      case 'reveal':
        return jsonResponse(await revealRecipient(service, body))
      default:
        return jsonResponse({ error: 'Неизвестное действие' }, 404)
    }
  } catch (error) {
    return jsonResponse({ error: errorMessage(error) }, 400)
  }
})

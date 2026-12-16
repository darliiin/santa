import { drawSecretSanta } from '@/lib/draw'
import type {
  AdminState,
  AppService,
  Assignment,
  Exclusion,
  Game,
  Participant,
  ParticipantInput,
  ParticipantOpenResult,
  ParticipantRevealResult,
  ParticipantStatus,
  PinnedPair,
  SessionInfo,
} from '@/types'

const STORAGE_KEY = 'secret-santa-demo-state-v1'
const SESSION_KEY = 'secret-santa-demo-session-v1'

type ParticipantEventType = 'link_opened' | 'recipient_viewed'

type StoredParticipant = Participant

interface StoredState {
  game: Game
  participants: StoredParticipant[]
  exclusions: Exclusion[]
  pins: PinnedPair[]
  assignments: Array<{
    id: string
    giverId: string
    receiverId: string
    drawVersion: number
  }>
  events: Array<{
    id: string
    participantId: string
    eventType: ParticipantEventType
    drawVersion: number
    createdAt: string
  }>
}

function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }

  return `id-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function createToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function createInitialState(): StoredState {
  const now = new Date().toISOString()

  return {
    game: {
      id: createId(),
      name: `Тайный Санта ${new Date().getFullYear()}`,
      status: 'setup',
      drawVersion: 0,
      drawnAt: null,
      createdAt: now,
    },
    participants: [],
    exclusions: [],
    pins: [],
    assignments: [],
    events: [],
  }
}

function normalizeContact(contact: string | null): string | null {
  const normalized = contact?.trim()
  return normalized ? normalized : null
}

function assertValidCredentials(email: string, password: string): void {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Введите корректный email')
  }
  if (password.length < 6) {
    throw new Error('Пароль должен содержать минимум 6 символов')
  }
}

export class DemoService implements AppService {
  readonly mode = 'demo' as const

  async getSession(): Promise<SessionInfo | null> {
    const email = localStorage.getItem(SESSION_KEY)
    return email ? { email } : null
  }

  async signIn(email: string, password: string): Promise<void> {
    assertValidCredentials(email, password)
    localStorage.setItem(SESSION_KEY, email.trim().toLowerCase())
  }

  async signUp(email: string, password: string): Promise<'session'> {
    assertValidCredentials(email, password)
    localStorage.setItem(SESSION_KEY, email.trim().toLowerCase())
    return 'session'
  }

  async signOut(): Promise<void> {
    localStorage.removeItem(SESSION_KEY)
  }

  async getAdminState(): Promise<AdminState> {
    return this.toAdminState(this.read())
  }

  async addParticipant(input: ParticipantInput): Promise<AdminState> {
    const state = this.read()
    this.assertCanEdit(state)

    const name = input.name.trim()
    if (!name) {
      throw new Error('Введите имя участника')
    }

    const duplicate = state.participants.some(
      (participant) => participant.name.trim().toLowerCase() === name.toLowerCase(),
    )
    if (duplicate) {
      throw new Error('Участник с таким именем уже добавлен')
    }

    state.participants.push({
      id: createId(),
      name,
      contact: normalizeContact(input.contact),
      token: createToken(),
    })
    this.write(state)
    return this.toAdminState(state)
  }

  async removeParticipant(participantId: string): Promise<AdminState> {
    const state = this.read()
    this.assertCanEdit(state)

    const participant = state.participants.find((item) => item.id === participantId)
    if (!participant) {
      throw new Error('Участник не найден')
    }

    state.participants = state.participants.filter((item) => item.id !== participantId)
    state.exclusions = state.exclusions.filter(
      (item) => item.giverId !== participantId && item.receiverId !== participantId,
    )
    state.pins = state.pins.filter(
      (item) => item.giverId !== participantId && item.receiverId !== participantId,
    )
    state.assignments = state.assignments.filter(
      (item) => item.giverId !== participantId && item.receiverId !== participantId,
    )
    state.events = state.events.filter((item) => item.participantId !== participantId)
    this.write(state)
    return this.toAdminState(state)
  }

  async addExclusion(giverId: string, receiverId: string): Promise<AdminState> {
    const state = this.read()
    this.assertCanEdit(state)

    if (giverId === receiverId) {
      throw new Error('Нельзя добавить исключение на самого себя')
    }

    const giver = state.participants.find((item) => item.id === giverId)
    const receiver = state.participants.find((item) => item.id === receiverId)
    if (!giver || !receiver) {
      throw new Error('Выберите двух участников')
    }

    const duplicate = state.exclusions.some(
      (item) =>
        (item.giverId === giverId && item.receiverId === receiverId) ||
        (item.giverId === receiverId && item.receiverId === giverId),
    )
    if (duplicate) {
      throw new Error('Такое исключение уже добавлено: оно действует в обе стороны')
    }

    const conflictsWithPin = state.pins.some(
      (item) =>
        (item.giverId === giverId && item.receiverId === receiverId) ||
        (item.giverId === receiverId && item.receiverId === giverId),
    )
    if (conflictsWithPin) {
      throw new Error('Эта пара зафиксирована: сначала удалите фиксированную пару')
    }

    state.exclusions.push({ id: createId(), giverId, receiverId })
    this.write(state)
    return this.toAdminState(state)
  }

  async removeExclusion(exclusionId: string): Promise<AdminState> {
    const state = this.read()
    this.assertCanEdit(state)

    const exclusion = state.exclusions.find((item) => item.id === exclusionId)
    if (!exclusion) {
      throw new Error('Исключение не найдено')
    }

    state.exclusions = state.exclusions.filter((item) => item.id !== exclusionId)
    this.write(state)
    return this.toAdminState(state)
  }

  async addPinnedPair(giverId: string, receiverId: string): Promise<AdminState> {
    const state = this.read()
    this.assertCanEdit(state)

    if (giverId === receiverId) {
      throw new Error('Нельзя зафиксировать пару с самим собой')
    }

    const giver = state.participants.find((item) => item.id === giverId)
    const receiver = state.participants.find((item) => item.id === receiverId)
    if (!giver || !receiver) {
      throw new Error('Выберите двух участников')
    }

    const excludedBothWays = state.exclusions.some(
      (item) =>
        (item.giverId === giverId && item.receiverId === receiverId) ||
        (item.giverId === receiverId && item.receiverId === giverId),
    )
    if (excludedBothWays) {
      throw new Error('Пара нарушает исключение: эти участники не дарят друг другу')
    }

    const duplicateGiver = state.pins.some((item) => item.giverId === giverId)
    if (duplicateGiver) {
      throw new Error(`${giver.name} уже зафиксирован(а) как даритель`)
    }
    const duplicateReceiver = state.pins.some((item) => item.receiverId === receiverId)
    if (duplicateReceiver) {
      throw new Error(`${receiver.name} уже зафиксирован(а) как получатель`)
    }

    state.pins.push({ id: createId(), giverId, receiverId })
    this.write(state)
    return this.toAdminState(state)
  }

  async removePinnedPair(pinId: string): Promise<AdminState> {
    const state = this.read()
    this.assertCanEdit(state)

    const pin = state.pins.find((item) => item.id === pinId)
    if (!pin) {
      throw new Error('Фиксированная пара не найдена')
    }

    state.pins = state.pins.filter((item) => item.id !== pinId)
    this.write(state)
    return this.toAdminState(state)
  }

  async runDraw(): Promise<AdminState> {
    const state = this.read()
    if (state.participants.length < 3) {
      throw new Error('Для жеребьёвки нужно минимум 3 участника')
    }

    const participantIds = state.participants.map((participant) => participant.id)
    const exclusionPairs = state.exclusions.map(
      (exclusion) => [exclusion.giverId, exclusion.receiverId] as const,
    )
    const pinPairs = state.pins.map((pin) => [pin.giverId, pin.receiverId] as const)
    const result = drawSecretSanta(participantIds, exclusionPairs, pinPairs)
    const drawVersion = state.game.drawVersion + 1
    const now = new Date().toISOString()

    for (const [giverId, receiverId] of result) {
      state.assignments.push({
        id: createId(),
        giverId,
        receiverId,
        drawVersion,
      })
    }

    state.game = {
      ...state.game,
      status: 'drawn',
      drawVersion,
      drawnAt: now,
    }
    this.write(state)
    return this.toAdminState(state)
  }

  async resetDraw(): Promise<AdminState> {
    const state = this.read()
    if (state.game.status !== 'drawn') {
      throw new Error('Сейчас нечего сбрасывать')
    }

    state.game = {
      ...state.game,
      status: 'setup',
      drawVersion: state.game.drawVersion + 1,
      drawnAt: null,
    }
    this.write(state)
    return this.toAdminState(state)
  }

  async swapReceiver(giverId: string): Promise<AdminState> {
    const state = this.read()
    if (state.game.status !== 'drawn') {
      throw new Error('Жеребьёвка ещё не проведена')
    }

    const current = state.assignments.find(
      (assignment) =>
        assignment.drawVersion === state.game.drawVersion && assignment.giverId === giverId,
    )
    if (!current) {
      throw new Error('Пара для этого участника не найдена')
    }
    if (state.pins.some((pin) => pin.giverId === giverId)) {
      throw new Error('Эта пара зафиксирована и не может быть изменена')
    }

    const restricted = new Set<string>()
    for (const exclusion of state.exclusions) {
      restricted.add(`${exclusion.giverId}->${exclusion.receiverId}`)
      restricted.add(`${exclusion.receiverId}->${exclusion.giverId}`)
    }
    const currentAssignments = state.assignments.filter(
      (assignment) => assignment.drawVersion === state.game.drawVersion,
    )
    const isAllowed = (giver: string, receiver: string): boolean =>
      giver !== receiver && !restricted.has(`${giver}->${receiver}`)

    const candidates = currentAssignments
      .filter(
        (assignment) =>
          assignment.giverId !== giverId &&
          !state.pins.some((pin) => pin.giverId === assignment.giverId),
      )
      .sort(() => Math.random() - 0.5)

    for (const candidate of candidates) {
      if (!isAllowed(giverId, candidate.receiverId) || !isAllowed(candidate.giverId, current.receiverId)) {
        continue
      }

      const drawVersion = state.game.drawVersion + 1
      const now = new Date().toISOString()
      for (const assignment of currentAssignments) {
        const receiverId =
          assignment.giverId === giverId
            ? candidate.receiverId
            : assignment.giverId === candidate.giverId
              ? current.receiverId
              : assignment.receiverId
        state.assignments.push({
          id: createId(),
          giverId: assignment.giverId,
          receiverId,
          drawVersion,
        })
      }
      state.game = { ...state.game, drawVersion, drawnAt: now }
      this.write(state)
      return this.toAdminState(state)
    }

    throw new Error(
      'Не нашлось допустимой замены для этой пары. Попробуйте перегенерировать всю жеребьёвку.',
    )
  }

  async openParticipantLink(token: string): Promise<ParticipantOpenResult> {
    const state = this.read()
    const participant = state.participants.find((item) => item.token === token.trim())
    if (!participant) {
      throw new Error('Ссылка не найдена. Проверьте, что адрес скопирован полностью.')
    }

    const assignment = this.currentAssignment(state, participant.id)
    this.recordEvent(state, participant.id, 'link_opened')
    this.write(state)

    return {
      participantName: participant.name,
      gameName: state.game.name,
      status: state.game.status,
      drawVersion: state.game.drawVersion,
      drawnAt: state.game.drawnAt,
      hasAssignment: Boolean(assignment),
      revealed: this.hasEvent(state, participant.id, 'recipient_viewed'),
    }
  }

  async revealParticipant(token: string): Promise<ParticipantRevealResult> {
    const state = this.read()
    const participant = state.participants.find((item) => item.token === token.trim())
    if (!participant) {
      throw new Error('Ссылка не найдена')
    }

    const assignment = this.currentAssignment(state, participant.id)
    if (!assignment) {
      throw new Error('Организатор ещё не провёл жеребьёвку')
    }

    const receiver = state.participants.find((item) => item.id === assignment.receiverId)
    if (!receiver) {
      throw new Error('Получатель не найден')
    }

    this.recordEvent(state, participant.id, 'recipient_viewed')
    this.write(state)
    return { receiverName: receiver.name }
  }

  private read(): StoredState {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      const initialState = createInitialState()
      this.write(initialState)
      return initialState
    }

    try {
      const parsed = JSON.parse(raw) as StoredState
      // Состояния, сохранённые до появления фиксированных пар.
      if (!Array.isArray(parsed.pins)) {
        parsed.pins = []
      }
      return parsed
    } catch {
      const initialState = createInitialState()
      this.write(initialState)
      return initialState
    }
  }

  private write(state: StoredState): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }

  private assertCanEdit(state: StoredState): void {
    if (state.game.status !== 'setup') {
      throw new Error('После жеребьёвки изменения заблокированы. Сначала сбросьте результат.')
    }
  }

  private currentAssignment(state: StoredState, participantId: string) {
    return state.assignments.find(
      (assignment) =>
        assignment.drawVersion === state.game.drawVersion &&
        assignment.giverId === participantId,
    )
  }

  private hasEvent(
    state: StoredState,
    participantId: string,
    eventType: ParticipantEventType,
  ): boolean {
    return state.events.some(
      (event) =>
        event.drawVersion === state.game.drawVersion &&
        event.participantId === participantId &&
        event.eventType === eventType,
    )
  }

  private recordEvent(
    state: StoredState,
    participantId: string,
    eventType: ParticipantEventType,
  ): void {
    if (this.hasEvent(state, participantId, eventType)) {
      return
    }

    state.events.push({
      id: createId(),
      participantId,
      eventType,
      drawVersion: state.game.drawVersion,
      createdAt: new Date().toISOString(),
    })
  }

  private toAdminState(state: StoredState): AdminState {
    const currentAssignments = state.assignments.filter(
      (assignment) => assignment.drawVersion === state.game.drawVersion,
    )
    const participantNames = new Map(
      state.participants.map((participant) => [participant.id, participant.name]),
    )
    const assignments: Assignment[] = currentAssignments.flatMap((assignment) => {
      const giverName = participantNames.get(assignment.giverId)
      const receiverName = participantNames.get(assignment.receiverId)

      if (!giverName || !receiverName) {
        return []
      }

      return [
        {
          id: assignment.id,
          giverId: assignment.giverId,
          giverName,
          receiverId: assignment.receiverId,
          receiverName,
        },
      ]
    })
    const uniqueParticipantsByEvent = (eventType: ParticipantEventType): number =>
      new Set(
        state.events
          .filter(
            (event) =>
              event.drawVersion === state.game.drawVersion && event.eventType === eventType,
          )
          .map((event) => event.participantId),
      ).size

    const participantStatuses: ParticipantStatus[] = state.participants.map((participant) => ({
      participantId: participant.id,
      linkOpened: this.hasEvent(state, participant.id, 'link_opened'),
      recipientViewed: this.hasEvent(state, participant.id, 'recipient_viewed'),
    }))

    return {
      game: state.game,
      participants: state.participants,
      exclusions: state.exclusions,
      pins: state.pins,
      assignments,
      participantStatuses,
      stats: {
        totalParticipants: state.participants.length,
        assigned: assignments.length,
        linksOpened: uniqueParticipantsByEvent('link_opened'),
        recipientsViewed: uniqueParticipantsByEvent('recipient_viewed'),
      },
    }
  }
}

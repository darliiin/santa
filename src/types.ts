export type GameStatus = 'setup' | 'drawn' | 'closed'

export interface Game {
  id: string
  name: string
  status: GameStatus
  drawVersion: number
  drawnAt: string | null
  createdAt: string
}

export interface Participant {
  id: string
  name: string
  contact: string | null
  token: string
}

export interface Exclusion {
  id: string
  giverId: string
  receiverId: string
}

export interface PinnedPair {
  id: string
  giverId: string
  receiverId: string
}

export interface Assignment {
  id: string
  giverId: string
  giverName: string
  receiverId: string
  receiverName: string
}

export interface AdminStats {
  totalParticipants: number
  assigned: number
  linksOpened: number
  recipientsViewed: number
}

export interface ParticipantStatus {
  participantId: string
  linkOpened: boolean
  recipientViewed: boolean
}

export interface AdminState {
  game: Game
  participants: Participant[]
  exclusions: Exclusion[]
  pins: PinnedPair[]
  assignments: Assignment[]
  participantStatuses: ParticipantStatus[]
  stats: AdminStats
}

export interface ParticipantOpenResult {
  participantName: string
  gameName: string
  status: GameStatus
  drawVersion: number
  drawnAt: string | null
  hasAssignment: boolean
  revealed: boolean
}

export interface ParticipantRevealResult {
  receiverName: string
}

export interface SessionInfo {
  email: string
}

export interface ParticipantInput {
  name: string
  contact: string | null
}

export interface AppService {
  readonly mode: 'supabase' | 'demo'
  getSession(): Promise<SessionInfo | null>
  signIn(email: string, password: string): Promise<void>
  signUp(email: string, password: string): Promise<'session' | 'confirmation'>
  signOut(): Promise<void>
  getAdminState(): Promise<AdminState>
  addParticipant(input: ParticipantInput): Promise<AdminState>
  removeParticipant(participantId: string): Promise<AdminState>
  addExclusion(giverId: string, receiverId: string): Promise<AdminState>
  removeExclusion(exclusionId: string): Promise<AdminState>
  addPinnedPair(giverId: string, receiverId: string): Promise<AdminState>
  removePinnedPair(pinId: string): Promise<AdminState>
  runDraw(): Promise<AdminState>
  resetDraw(): Promise<AdminState>
  swapReceiver(giverId: string): Promise<AdminState>
  openParticipantLink(token: string): Promise<ParticipantOpenResult>
  revealParticipant(token: string): Promise<ParticipantRevealResult>
}

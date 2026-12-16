import { createClient, FunctionsHttpError } from '@supabase/supabase-js'
import { z } from 'zod'

import type {
  AdminState,
  AppService,
  ParticipantInput,
  ParticipantOpenResult,
  ParticipantRevealResult,
  SessionInfo,
} from '@/types'

const gameSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(['setup', 'drawn', 'closed']),
  drawVersion: z.number().int(),
  drawnAt: z.string().nullable(),
  createdAt: z.string(),
})

const participantSchema = z.object({
  id: z.string(),
  name: z.string(),
  contact: z.string().nullable(),
  token: z.string(),
})

const exclusionSchema = z.object({
  id: z.string(),
  giverId: z.string(),
  receiverId: z.string(),
})

const pinSchema = z.object({
  id: z.string(),
  giverId: z.string(),
  receiverId: z.string(),
})

const assignmentSchema = z.object({
  id: z.string(),
  giverId: z.string(),
  giverName: z.string(),
  receiverId: z.string(),
  receiverName: z.string(),
})

const statsSchema = z.object({
  totalParticipants: z.number().int(),
  assigned: z.number().int(),
  linksOpened: z.number().int(),
  recipientsViewed: z.number().int(),
})

const participantStatusSchema = z.object({
  participantId: z.string(),
  linkOpened: z.boolean(),
  recipientViewed: z.boolean(),
})

const adminStateSchema = z.object({
  game: gameSchema,
  participants: z.array(participantSchema),
  exclusions: z.array(exclusionSchema),
  pins: z.array(pinSchema),
  assignments: z.array(assignmentSchema),
  participantStatuses: z.array(participantStatusSchema),
  stats: statsSchema,
})

const participantOpenSchema = z.object({
  participantName: z.string(),
  gameName: z.string(),
  status: z.enum(['setup', 'drawn', 'closed']),
  drawVersion: z.number().int(),
  drawnAt: z.string().nullable(),
  hasAssignment: z.boolean(),
  revealed: z.boolean(),
})

const participantRevealSchema = z.object({
  receiverName: z.string(),
})

export function isSupabaseConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

  return Boolean(
    url &&
      anonKey &&
      /^https:\/\/[^/]+/i.test(url) &&
      anonKey.length >= 20,
  )
}

export class SupabaseService implements AppService {
  readonly mode = 'supabase' as const
  private readonly client = createClient(
    import.meta.env.VITE_SUPABASE_URL as string,
    import.meta.env.VITE_SUPABASE_ANON_KEY as string,
  )

  async getSession(): Promise<SessionInfo | null> {
    const { data, error } = await this.client.auth.getSession()
    if (error) {
      throw new Error(error.message)
    }

    const email = data.session?.user.email
    return email ? { email } : null
  }

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await this.client.auth.signInWithPassword({ email, password })
    if (error) {
      throw new Error(error.message)
    }
  }

  async signUp(email: string, password: string): Promise<'session' | 'confirmation'> {
    const { data, error } = await this.client.auth.signUp({ email, password })
    if (error) {
      throw new Error(error.message)
    }

    return data.session ? 'session' : 'confirmation'
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut()
    if (error) {
      throw new Error(error.message)
    }
  }

  async getAdminState(): Promise<AdminState> {
    return this.invokeAdmin('get-state')
  }

  async addParticipant(input: ParticipantInput): Promise<AdminState> {
    return this.invokeAdmin('add-participant', { ...input })
  }

  async removeParticipant(participantId: string): Promise<AdminState> {
    return this.invokeAdmin('remove-participant', { participantId })
  }

  async addExclusion(giverId: string, receiverId: string): Promise<AdminState> {
    return this.invokeAdmin('add-exclusion', { giverId, receiverId })
  }

  async removeExclusion(exclusionId: string): Promise<AdminState> {
    return this.invokeAdmin('remove-exclusion', { exclusionId })
  }

  async addPinnedPair(giverId: string, receiverId: string): Promise<AdminState> {
    return this.invokeAdmin('add-pin', { giverId, receiverId })
  }

  async removePinnedPair(pinId: string): Promise<AdminState> {
    return this.invokeAdmin('remove-pin', { pinId })
  }

  async runDraw(): Promise<AdminState> {
    return this.invokeAdmin('run-draw')
  }

  async resetDraw(): Promise<AdminState> {
    return this.invokeAdmin('reset-draw')
  }

  async swapReceiver(giverId: string): Promise<AdminState> {
    return this.invokeAdmin('swap-receiver', { giverId })
  }

  async openParticipantLink(token: string): Promise<ParticipantOpenResult> {
    const data = await this.invokeParticipant('open', { token })
    return participantOpenSchema.parse(data)
  }

  async revealParticipant(token: string): Promise<ParticipantRevealResult> {
    const data = await this.invokeParticipant('reveal', { token })
    return participantRevealSchema.parse(data)
  }

  private async invokeAdmin(action: string, payload: Record<string, unknown> = {}): Promise<AdminState> {
    const data = await this.invoke('admin-api', { action, ...payload })
    return adminStateSchema.parse(data)
  }

  private async invokeParticipant(action: string, payload: Record<string, unknown>): Promise<unknown> {
    return this.invoke('participant-api', { action, ...payload })
  }

  private async invoke(functionName: string, body: Record<string, unknown>): Promise<unknown> {
    const { data, error } = await this.client.functions.invoke(functionName, { body })
    if (error) {
      // FunctionsHttpError прячет текст ошибки за общей фразой;
      // достаём реальное сообщение из тела ответа функции.
      if (error instanceof FunctionsHttpError) {
        try {
          const parsed: unknown = await error.context.json()
          if (
            parsed !== null &&
            typeof parsed === 'object' &&
            'error' in parsed &&
            typeof parsed.error === 'string' &&
            parsed.error.length > 0
          ) {
            throw new Error(parsed.error)
          }
        } catch (parseError) {
          if (parseError instanceof SyntaxError) {
            // Тело не JSON — оставляем стандартное сообщение.
          } else {
            throw parseError
          }
        }
      }
      throw new Error(error.message)
    }

    return data
  }
}

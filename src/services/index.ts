import type { AppService } from '@/types'

import { DemoService } from './demo'
import { SupabaseService, isSupabaseConfigured } from './supabase'

let service: AppService | undefined

export function getAppService(): AppService {
  if (!service) {
    service = isSupabaseConfigured() ? new SupabaseService() : new DemoService()
  }

  return service
}

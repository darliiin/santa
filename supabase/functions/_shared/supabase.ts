import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'

export function createServiceClient(): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('SUPABASE_URL или SUPABASE_SERVICE_ROLE_KEY не настроены')
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

export function createAuthClient(authorization: string | null): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')

  if (!supabaseUrl || !anonKey) {
    throw new Error('SUPABASE_URL или SUPABASE_ANON_KEY не настроены')
  }

  return createClient(supabaseUrl, anonKey, {
    global: authorization ? { headers: { Authorization: authorization } } : {},
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

export async function requireUser(authorization: string | null): Promise<string> {
  if (!authorization) {
    throw new Error('Требуется вход организатора')
  }

  const authClient = createAuthClient(authorization)
  const { data, error } = await authClient.auth.getUser()
  if (error || !data.user) {
    throw new Error('Сессия организатора недействительна')
  }
  return data.user.id
}

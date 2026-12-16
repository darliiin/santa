export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

export function handleOptions(): Response {
  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  })
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json()
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new Error('invalid body')
    }
    return body as Record<string, unknown>
  } catch {
    throw new Error('Ожидался JSON-объект в теле запроса')
  }
}

export function asString(value: unknown, field: string, maxLength = 500): string {
  if (typeof value !== 'string') {
    throw new Error(`Поле ${field} должно быть строкой`)
  }
  const normalized = value.trim()
  if (!normalized) {
    throw new Error(`Поле ${field} не должно быть пустым`)
  }
  if (normalized.length > maxLength) {
    throw new Error(`Поле ${field} слишком длинное`)
  }
  return normalized
}

export function asOptionalString(value: unknown, field: string, maxLength = 500): string | null {
  if (value === null || value === undefined || value === '') {
    return null
  }
  return asString(value, field, maxLength)
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message: unknown }).message)
  }
  return 'Неизвестная ошибка сервера'
}

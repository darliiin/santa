const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function concatBytes(first: Uint8Array, second: Uint8Array): Uint8Array {
  const result = new Uint8Array(first.length + second.length)
  result.set(first, 0)
  result.set(second, first.length)
  return result
}

export function generateToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return bytesToHex(bytes)
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(token))
  return bytesToHex(new Uint8Array(digest))
}

async function getTokenEncryptionKey(): Promise<CryptoKey> {
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!serviceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY не настроен')
  }

  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(serviceRoleKey))
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ])
}

export async function encryptToken(token: string): Promise<string> {
  const key = await getTokenEncryptionKey()
  const iv = new Uint8Array(12)
  crypto.getRandomValues(iv)
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      textEncoder.encode(token),
    ),
  )
  return bytesToBase64(concatBytes(iv, cipher))
}

export async function decryptToken(cipher: string): Promise<string> {
  const key = await getTokenEncryptionKey()
  const packed = base64ToBytes(cipher)
  if (packed.length <= 12) {
    throw new Error('Некорректная зашифрованная ссылка')
  }

  const iv = packed.slice(0, 12)
  const payload = packed.slice(12)
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, payload)
  return textDecoder.decode(plain)
}

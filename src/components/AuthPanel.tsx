import { useState } from 'react'
import type { FormEvent } from 'react'
import { LogIn } from 'lucide-react'

import { AppMark } from '@/components/AppMark'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { AppService } from '@/types'

interface AuthPanelProps {
  service: AppService
  onAuthed: (email: string) => void
}

export function AuthPanel({ service, onAuthed }: AuthPanelProps) {
  const [isSignUp, setIsSignUp] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setMessage(null)

    try {
      if (isSignUp) {
        const result = await service.signUp(email, password)
        if (result === 'confirmation') {
          setMessage('Аккаунт создан. Подтвердите вход по ссылке из письма, затем войдите здесь.')
          setIsSignUp(false)
        } else {
          onAuthed(email)
        }
      } else {
        await service.signIn(email, password)
        onAuthed(email)
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось выполнить вход')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center px-4 py-10">
      <Card className="w-full max-w-md border-white/70 bg-card/95 shadow-xl shadow-emerald-950/10">
        <CardHeader className="items-center text-center">
          <AppMark />
          <CardTitle className="mt-4 text-2xl">Тайный Санта</CardTitle>
          <CardDescription>
            Войдите, чтобы управлять участниками и запустить жеребьёвку
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-5" onSubmit={handleSubmit}>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Пароль</Label>
              <Input
                id="password"
                type="password"
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                placeholder="Минимум 6 символов"
                minLength={6}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>

            {message ? (
              <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground" role="alert">
                {message}
              </p>
            ) : null}

            <Button className="w-full" type="submit" disabled={busy}>
              <LogIn className="size-4" />
              {busy ? 'Проверяем…' : isSignUp ? 'Создать аккаунт' : 'Войти'}
            </Button>
          </form>

          <button
            type="button"
            className="mt-5 w-full cursor-pointer text-center text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            onClick={() => {
              setIsSignUp((current) => !current)
              setMessage(null)
            }}
          >
            {isSignUp ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Создать'}
          </button>

          {service.mode === 'demo' ? (
            <p className="mt-5 rounded-lg border border-dashed border-border px-3 py-2 text-xs leading-5 text-muted-foreground">
              Сейчас включён демонстрационный режим: данные хранятся только в этом браузере.
              Для публикации добавьте переменные Supabase в настройки сборки.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </main>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, LogOut } from 'lucide-react'
import { toast } from 'sonner'

import { AuthPanel } from '@/components/AuthPanel'
import { AppMark } from '@/components/AppMark'
import { DrawControls } from '@/components/DrawControls'
import { ExclusionsEditor } from '@/components/ExclusionsEditor'
import { PinsEditor } from '@/components/PinsEditor'
import { ParticipantsManager } from '@/components/ParticipantsManager'
import { ResultsTable } from '@/components/ResultsTable'
import { StatsCards } from '@/components/StatsCards'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getAppService } from '@/services'
import type { AdminState, SessionInfo } from '@/types'

export default function AdminPage() {
  const service = useMemo(() => getAppService(), [])
  const [session, setSession] = useState<SessionInfo | null | undefined>(undefined)
  const [state, setState] = useState<AdminState | null>(null)
  const [pageError, setPageError] = useState<string | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)

  const loadState = useCallback(async () => {
    setPageError(null)
    try {
      setState(await service.getAdminState())
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось загрузить данные игры'
      setPageError(message)
      toast.error(message)
    }
  }, [service])

  useEffect(() => {
    let mounted = true

    service
      .getSession()
      .then((currentSession) => {
        if (mounted) {
          setSession(currentSession)
        }
      })
      .catch((error: unknown) => {
        if (mounted) {
          setPageError(error instanceof Error ? error.message : 'Не удалось проверить вход')
          setSession(null)
        }
      })

    return () => {
      mounted = false
    }
  }, [service])

  useEffect(() => {
    if (session) {
      void loadState()
    }
  }, [session, loadState])

  async function handleSignOut() {
    setLoggingOut(true)
    try {
      await service.signOut()
      setSession(null)
      setState(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось выйти')
    } finally {
      setLoggingOut(false)
    }
  }

  if (session === undefined) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center px-4">
        <div className="flex items-center gap-3 text-muted-foreground">
          <Loader2 className="size-5 animate-spin" />
          <span>Проверяем вход…</span>
        </div>
      </main>
    )
  }

  if (session === null) {
    return <AuthPanel service={service} onAuthed={(email) => setSession({ email })} />
  }

  return (
    <div className="min-h-[100dvh]">
      <header className="border-b bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <AppMark className="size-10 rounded-xl" />
            <div className="min-w-0">
              <p className="truncate text-sm text-muted-foreground">{session.email}</p>
              <h1 className="truncate text-xl font-bold sm:text-2xl">Тайный Санта</h1>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {state ? (
              <Badge variant={state.game.status === 'setup' ? 'secondary' : 'default'}>
                {state.game.status === 'setup' ? 'Подготовка' : 'Жеребьёвка проведена'}
              </Badge>
            ) : null}
            <Button variant="outline" size="sm" onClick={handleSignOut} disabled={loggingOut}>
              <LogOut className="size-4" />
              <span className="hidden sm:inline">{loggingOut ? 'Выход…' : 'Выйти'}</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
        {service.mode === 'demo' ? (
          <div className="rounded-lg border border-dashed border-accent/40 bg-card/80 px-4 py-3 text-sm leading-6 text-muted-foreground">
            <span className="font-semibold text-foreground">Демонстрационный режим.</span>{' '}
            Данные хранятся только в этом браузере и не отправляются на сервер. После настройки
            Supabase этот экран будет работать с общей базой.
          </div>
        ) : null}

        {pageError ? (
          <Card className="border-destructive/30">
            <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold">Не удалось загрузить игру</p>
                <p className="mt-1 text-sm text-muted-foreground">{pageError}</p>
              </div>
              <Button variant="outline" onClick={loadState}>
                Повторить
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {!state && !pageError ? (
          <div className="flex items-center justify-center gap-3 py-20 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
            <span>Загружаем данные…</span>
          </div>
        ) : null}

        {state ? (
          <>
            <StatsCards state={state} />

            {state.game.status === 'setup' ? (
              <>
                <div className="grid gap-5 lg:grid-cols-5">
                  <div className="min-w-0 lg:col-span-3">
                    <ParticipantsManager
                      state={state}
                      service={service}
                      onStateChange={setState}
                    />
                  </div>
                  <div className="min-w-0 lg:col-span-2">
                    <ExclusionsEditor state={state} service={service} onStateChange={setState} />
                  </div>
                </div>
                <div className="mt-5">
                  <PinsEditor state={state} service={service} onStateChange={setState} />
                </div>
                <DrawControls state={state} service={service} onStateChange={setState} />
              </>
            ) : (
              <>
                <div className="grid gap-5 lg:grid-cols-3">
                  <div className="min-w-0 lg:col-span-2">
                    <ResultsTable state={state} service={service} onStateChange={setState} />
                  </div>
                  <div className="min-w-0">
                    <DrawControls state={state} service={service} onStateChange={setState} />
                  </div>
                </div>
                <ParticipantsManager state={state} service={service} onStateChange={setState} />
              </>
            )}
          </>
        ) : null}
      </main>
    </div>
  )
}

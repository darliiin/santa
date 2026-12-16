import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { Eye, Gift, Hourglass, Loader2, ShieldCheck } from 'lucide-react'

import { AppMark } from '@/components/AppMark'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getAppService } from '@/services'
import type { ParticipantOpenResult } from '@/types'

type PageState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; data: ParticipantOpenResult }

export default function ParticipantPage() {
  const service = useMemo(() => getAppService(), [])
  const { token } = useParams()
  const [pageState, setPageState] = useState<PageState>({ kind: 'loading' })
  const [receiverName, setReceiverName] = useState<string | null>(null)
  const [revealing, setRevealing] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const openLink = useCallback(async () => {
    if (!token) {
      setPageState({ kind: 'error', message: 'В ссылке отсутствует персональный код.' })
      return
    }

    setPageState({ kind: 'loading' })
    try {
      const data = await service.openParticipantLink(token)
      setPageState({ kind: 'ready', data })
      setReceiverName(null)
      setActionError(null)
    } catch (error) {
      setPageState({
        kind: 'error',
        message: error instanceof Error ? error.message : 'Не удалось открыть ссылку',
      })
    }
  }, [service, token])

  useEffect(() => {
    void openLink()
  }, [openLink])

  useEffect(() => {
    if (pageState.kind === 'ready') {
      document.title = `${pageState.data.gameName} · ${pageState.data.participantName}`
    }
  }, [pageState])

  async function revealRecipient() {
    if (!token) {
      setActionError('В ссылке отсутствует персональный код.')
      return
    }

    setRevealing(true)
    setActionError(null)
    try {
      const result = await service.revealParticipant(token)
      setReceiverName(result.receiverName)
      setPageState((current) =>
        current.kind === 'ready'
          ? { kind: 'ready', data: { ...current.data, revealed: true, hasAssignment: true } }
          : current,
      )
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Не удалось показать результат')
    } finally {
      setRevealing(false)
    }
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-6 flex items-center justify-center gap-3">
          <AppMark />
          <div>
            <p className="text-sm font-medium text-muted-foreground">Персональная страница</p>
            <h1 className="text-xl font-bold">Тайный Санта</h1>
          </div>
        </div>

        {pageState.kind === 'loading' ? (
          <Card className="border-white/70 bg-card/95 shadow-xl shadow-emerald-950/10">
            <CardContent className="flex items-center justify-center gap-3 p-10 text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
              <span>Открываем вашу ссылку…</span>
            </CardContent>
          </Card>
        ) : null}

        {pageState.kind === 'error' ? (
          <Card className="border-white/70 bg-card/95 shadow-xl shadow-emerald-950/10">
            <CardHeader>
              <CardTitle>Ссылка не открылась</CardTitle>
              <CardDescription>{pageState.message}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onClick={openLink}>
                Повторить
              </Button>
            </CardContent>
          </Card>
        ) : null}

        {pageState.kind === 'ready' ? (
          <Card className="overflow-hidden border-white/70 bg-card/95 shadow-xl shadow-emerald-950/10">
            <CardHeader className="text-center">
              <CardTitle className="text-2xl sm:text-3xl">
                Привет, {pageState.data.participantName}!
              </CardTitle>
              <CardDescription className="text-base">
                {pageState.data.gameName}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {receiverName ? (
                <div className="rounded-2xl bg-primary px-5 py-8 text-center text-primary-foreground">
                  <Gift className="mx-auto size-8" />
                  <p className="mt-3 text-sm text-primary-foreground/80">Твой получатель</p>
                  <p className="mt-1 text-4xl font-extrabold tracking-tight">{receiverName}</p>
                </div>
              ) : pageState.data.hasAssignment ? (
                <div className="rounded-2xl border border-dashed border-border bg-secondary/60 px-5 py-8 text-center">
                  <ShieldCheck className="mx-auto size-8 text-primary" />
                  <p className="mt-3 text-lg font-semibold">Твой получатель скрыт</p>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    Нажми кнопку ниже, когда будешь готов узнать результат. Повторное открытие
                    ссылки не меняет назначение.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-border bg-secondary/60 px-5 py-8 text-center">
                  <Hourglass className="mx-auto size-8 text-primary" />
                  <p className="mt-3 text-lg font-semibold">Жеребьёвка ещё не проведена</p>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    Организатор пока готовит список участников. Загляни сюда немного позже.
                  </p>
                </div>
              )}

              {actionError ? (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
                  {actionError}
                </p>
              ) : null}

              {pageState.data.hasAssignment && !receiverName ? (
                <Button className="w-full" size="lg" onClick={revealRecipient} disabled={revealing}>
                  <Eye className="size-4" />
                  {revealing
                    ? 'Открываем…'
                    : pageState.data.revealed
                      ? 'Показать получателя ещё раз'
                      : 'Узнать, кому дарить'}
                </Button>
              ) : null}

              <p className="text-center text-xs leading-5 text-muted-foreground">
                Данные доступны только по этой персональной ссылке. Никому её не пересылай,
                пока не хочешь раскрыть результат.
              </p>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </main>
  )
}

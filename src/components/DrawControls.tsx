import { useState } from 'react'
import { Lock, RotateCcw, ShieldCheck, Shuffle } from 'lucide-react'
import { toast } from 'sonner'

import type { AdminState, AppService } from '@/types'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'

interface DrawControlsProps {
  state: AdminState
  service: AppService
  onStateChange: (state: AdminState) => void
}

export function DrawControls({ state, service, onStateChange }: DrawControlsProps) {
  const [busyAction, setBusyAction] = useState<'run' | 'reset' | null>(null)
  const [confirmRedraw, setConfirmRedraw] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const isSetup = state.game.status === 'setup'
  const canRun = state.participants.length >= 3

  async function runDraw() {
    setBusyAction('run')
    try {
      const nextState = await service.runDraw()
      onStateChange(nextState)
      toast.success('Жеребьёвка успешно проведена')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось провести жеребьёвку')
    } finally {
      setBusyAction(null)
      setConfirmRedraw(false)
    }
  }

  async function resetDraw() {
    setBusyAction('reset')
    try {
      const nextState = await service.resetDraw()
      onStateChange(nextState)
      toast.success('Результат сброшен, участники снова доступны для редактирования')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось сбросить результат')
    } finally {
      setBusyAction(null)
      setConfirmReset(false)
    }
  }

  return (
    <Card className="border-white/70 bg-card/95 shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle>Жеребьёвка</CardTitle>
          <Badge variant={isSetup ? 'secondary' : 'default'}>
            {isSetup ? 'Подготовка' : 'Проведена'}
          </Badge>
        </div>
        <CardDescription>
          Каждый участник дарит ровно одному человеку, а сам себе не достаётся
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {isSetup ? (
          <>
            <ul className="grid gap-3 text-sm sm:grid-cols-3">
              <li className="rounded-lg bg-secondary/70 p-3">
                <span className="font-semibold">Участники</span>
                <p className="mt-1 text-muted-foreground">Минимум 3 человека</p>
              </li>
              <li className="rounded-lg bg-secondary/70 p-3">
                <span className="font-semibold">Исключения</span>
                <p className="mt-1 text-muted-foreground">Проверяются все запреты</p>
              </li>
              <li className="rounded-lg bg-secondary/70 p-3">
                <span className="font-semibold">Сервер</span>
                <p className="mt-1 text-muted-foreground">Результат нельзя подменить в браузере</p>
              </li>
            </ul>
            <Button size="lg" onClick={runDraw} disabled={!canRun || busyAction !== null}>
              <Shuffle className="size-4" />
              {busyAction === 'run' ? 'Проводим…' : 'Запустить жеребьёвку'}
            </Button>
            {!canRun ? (
              <p className="text-sm text-muted-foreground">
                Добавьте ещё {3 - state.participants.length}{' '}
                {3 - state.participants.length === 1 ? 'участника' : 'участников'}.
              </p>
            ) : null}
          </>
        ) : (
          <>
            <div className="flex items-start gap-3 rounded-lg bg-secondary/70 p-4">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="text-sm leading-6">
                <p className="font-semibold">Результаты уже сохранены</p>
                <p className="text-muted-foreground">
                  Участники продолжают использовать прежние ссылки. Статусы просмотра относятся
                  к текущей версии жеребьёвки.
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => setConfirmRedraw(true)}>
                <Shuffle className="size-4" />
                Провести заново
              </Button>
              <Button variant="outline" onClick={() => setConfirmReset(true)}>
                <RotateCcw className="size-4" />
                Сбросить результат
              </Button>
            </div>
            <Separator />
            <div className="flex items-start gap-2 text-sm text-muted-foreground">
              <Lock className="mt-0.5 size-4 shrink-0" />
              <p>Участники и исключения заблокированы до сброса.</p>
            </div>
          </>
        )}
      </CardContent>

      <AlertDialog open={confirmRedraw} onOpenChange={setConfirmRedraw}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Провести жеребьёвку заново?</AlertDialogTitle>
            <AlertDialogDescription>
              Текущие назначения будут заменены новыми, а статусы просмотра начнут собираться
              заново. Персональные ссылки участников не изменятся.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={runDraw} disabled={busyAction !== null}>
              {busyAction === 'run' ? 'Проводим…' : 'Провести заново'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Сбросить результат?</AlertDialogTitle>
            <AlertDialogDescription>
              Текущие назначения перестанут отображаться, статусы просмотра обнулятся, а состав
              участников и исключения снова станут доступны для редактирования.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={resetDraw} disabled={busyAction !== null}>
              {busyAction === 'reset' ? 'Сбрасываем…' : 'Сбросить'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

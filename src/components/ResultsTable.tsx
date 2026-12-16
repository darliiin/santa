import { useState } from 'react'
import { ArrowLeftRight, Check, Dices, Eye, Minus } from 'lucide-react'
import { toast } from 'sonner'

import type { AdminState, AppService } from '@/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

interface ResultsTableProps {
  state: AdminState
  service?: AppService
  onStateChange?: (state: AdminState) => void
}

function StatusBadge({ active, label }: { active: boolean; label: string }) {
  return (
    <Badge variant={active ? 'default' : 'secondary'} className="gap-1.5">
      {active ? <Check className="size-3" /> : <Minus className="size-3" />}
      {label}
    </Badge>
  )
}

export function ResultsTable({ state, service, onStateChange }: ResultsTableProps) {
  const [confirmReshuffle, setConfirmReshuffle] = useState(false)
  const [busy, setBusy] = useState(false)
  const canReshuffle = Boolean(service && onStateChange && state.game.status === 'drawn')

  async function reshuffle() {
    if (!service || !onStateChange) {
      return
    }
    setBusy(true)
    try {
      const nextState = await service.runDraw()
      onStateChange(nextState)
      toast.success('Жеребьёвка перегенерирована')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось перегенерировать')
    } finally {
      setBusy(false)
      setConfirmReshuffle(false)
    }
  }

  async function swapReceiver(giverId: string, giverName: string) {
    if (!service || !onStateChange) {
      return
    }
    setBusy(true)
    try {
      const nextState = await service.swapReceiver(giverId)
      onStateChange(nextState)
      const pair = nextState.assignments.find((assignment) => assignment.giverId === giverId)
      toast.success(
        pair
          ? `${giverName} теперь дарит ${pair.receiverName}`
          : `Пара для ${giverName} обновлена`,
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось заменить получателя')
    } finally {
      setBusy(false)
    }
  }

  const statusByParticipant = new Map(
    state.participantStatuses.map((status) => [status.participantId, status]),
  )
  const sortedAssignments = [...state.assignments].sort((first, second) =>
    first.giverName.localeCompare(second.giverName, 'ru'),
  )

  return (
    <Card className="border-white/70 bg-card/95 shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle>Результаты</CardTitle>
          <Badge variant="secondary">{state.assignments.length}</Badge>
          {canReshuffle ? (
            <Button
              variant="outline"
              size="sm"
              className="ml-auto gap-1.5"
              onClick={() => setConfirmReshuffle(true)}
              disabled={busy}
            >
              <ArrowLeftRight className="size-4" />
              Перегенерировать
            </Button>
          ) : null}
        </div>
        <CardDescription>
          Актуальная версия жеребьёвки №{state.game.drawVersion}
          {state.game.drawnAt
            ? ` от ${new Date(state.game.drawnAt).toLocaleString('ru-RU', {
                day: 'numeric',
                month: 'long',
                hour: '2-digit',
                minute: '2-digit',
              })}`
            : ''}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {sortedAssignments.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Дарит</TableHead>
                  <TableHead>Получатель</TableHead>
                  <TableHead>Ссылка открыта</TableHead>
                  <TableHead>Результат просмотрен</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedAssignments.map((assignment) => {
                  const status = statusByParticipant.get(assignment.giverId)
                  const pinned = state.pins.some((pin) => pin.giverId === assignment.giverId)
                  return (
                    <TableRow key={assignment.id}>
                      <TableCell className="font-medium">{assignment.giverName}</TableCell>
                      <TableCell>
                        <span className="flex items-center gap-2">
                          {assignment.receiverName}
                          {canReshuffle ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              aria-label={`Перекинуть получателя для ${assignment.giverName}`}
                              title={
                                pinned
                                  ? 'Пара зафиксирована и не меняется'
                                  : 'Подобрать другого получателя'
                              }
                              onClick={() => swapReceiver(assignment.giverId, assignment.giverName)}
                              disabled={busy || pinned}
                            >
                              <Dices className="size-4" />
                            </Button>
                          ) : null}
                        </span>
                      </TableCell>
                      <TableCell>
                        <StatusBadge active={Boolean(status?.linkOpened)} label={status?.linkOpened ? 'Да' : 'Нет'} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          active={Boolean(status?.recipientViewed)}
                          label={status?.recipientViewed ? 'Да' : 'Нет'}
                        />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-3 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            <Eye className="size-5 shrink-0" />
            <p>Результаты появятся после запуска жеребьёвки.</p>
          </div>
        )}
      </CardContent>

      <AlertDialog open={confirmReshuffle} onOpenChange={setConfirmReshuffle}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Перегенерировать жеребьёвку?</AlertDialogTitle>
            <AlertDialogDescription>
              Текущие пары будут заменены новыми с теми же участниками, исключениями и
              фиксированными парами. Статусы просмотра начнут собираться заново, а ссылки
              участников не изменятся.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={reshuffle} disabled={busy}>
              {busy ? 'Перегенерируем…' : 'Перегенерировать'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

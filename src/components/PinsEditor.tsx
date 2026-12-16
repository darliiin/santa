import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Pin, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import type { AdminState, AppService } from '@/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

interface PinsEditorProps {
  state: AdminState
  service: AppService
  onStateChange: (state: AdminState) => void
}

export function PinsEditor({ state, service, onStateChange }: PinsEditorProps) {
  const [giverId, setGiverId] = useState('')
  const [receiverId, setReceiverId] = useState('')
  const [busy, setBusy] = useState(false)
  const isSetup = state.game.status === 'setup'

  useEffect(() => {
    if (!state.participants.some((participant) => participant.id === giverId)) {
      setGiverId('')
    }
    if (!state.participants.some((participant) => participant.id === receiverId)) {
      setReceiverId('')
    }
  }, [state.participants, giverId, receiverId])

  const participantName = (participantId: string) =>
    state.participants.find((participant) => participant.id === participantId)?.name ?? 'Удалённый участник'

  const pinnedGiverIds = new Set(state.pins.map((pin) => pin.giverId))
  const pinnedReceiverIds = new Set(state.pins.map((pin) => pin.receiverId))

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)

    try {
      const nextState = await service.addPinnedPair(giverId, receiverId)
      onStateChange(nextState)
      setGiverId('')
      setReceiverId('')
      toast.success('Фиксированная пара добавлена')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось добавить пару')
    } finally {
      setBusy(false)
    }
  }

  async function removePin(pinId: string) {
    setBusy(true)
    try {
      const nextState = await service.removePinnedPair(pinId)
      onStateChange(nextState)
      toast.success('Фиксированная пара удалена')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось удалить пару')
    } finally {
      setBusy(false)
    }
  }

  const canAdd = isSetup && state.participants.length >= 2 && giverId && receiverId && giverId !== receiverId

  return (
    <Card className="border-white/70 bg-card/95 shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle>Фиксированные пары</CardTitle>
          <Badge variant="secondary">{state.pins.length}</Badge>
        </div>
        <CardDescription>
          Жёстко задаёт пару: «А дарит Б» сохранится при жеребьёвке, остальных алгоритм раздаст сам
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {isSetup ? (
          <form className="grid gap-3 sm:grid-cols-[1fr_auto_1fr_auto] sm:items-end" onSubmit={handleSubmit}>
            <div className="space-y-2">
              <span className="text-sm font-medium leading-none">Кто дарит</span>
              <Select value={giverId} onValueChange={setGiverId} disabled={state.participants.length < 2}>
                <SelectTrigger className="w-full" aria-label="Кто дарит">
                  <SelectValue placeholder="Выберите участника" />
                </SelectTrigger>
                <SelectContent>
                  {state.participants.map((participant) => (
                    <SelectItem key={participant.id} value={participant.id}>
                      {participant.name}
                      {pinnedGiverIds.has(participant.id) ? ' (уже дарит)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Pin className="mx-auto size-4 text-muted-foreground" aria-hidden="true" />
            <div className="space-y-2">
              <span className="text-sm font-medium leading-none">Кому дарит</span>
              <Select value={receiverId} onValueChange={setReceiverId} disabled={state.participants.length < 2}>
                <SelectTrigger className="w-full" aria-label="Кому дарит">
                  <SelectValue placeholder="Выберите участника" />
                </SelectTrigger>
                <SelectContent>
                  {state.participants.map((participant) => (
                    <SelectItem key={participant.id} value={participant.id}>
                      {participant.name}
                      {pinnedReceiverIds.has(participant.id) ? ' (уже получает)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={!canAdd || busy}>
              <Plus className="size-4" />
              Задать
            </Button>
          </form>
        ) : (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            После жеребьёвки список пар заблокирован.
          </p>
        )}

        {state.pins.length > 0 ? (
          <ul className="divide-y rounded-lg border">
            {state.pins.map((pin) => (
              <li key={pin.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2 text-sm">
                  <span className="truncate font-medium">{participantName(pin.giverId)}</span>
                  <span className="shrink-0 text-muted-foreground">обязательно дарит</span>
                  <span className="truncate">{participantName(pin.receiverId)}</span>
                </div>
                {isSetup ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Удалить фиксированную пару"
                    onClick={() => removePin(pin.id)}
                    disabled={busy}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            Пар пока нет. Можно, например, сразу задать: «Таня дарит Ире».
          </div>
        )}
      </CardContent>
    </Card>
  )
}

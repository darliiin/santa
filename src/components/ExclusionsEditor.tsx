import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeftRight, Plus, Trash2 } from 'lucide-react'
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

interface ExclusionsEditorProps {
  state: AdminState
  service: AppService
  onStateChange: (state: AdminState) => void
}

export function ExclusionsEditor({ state, service, onStateChange }: ExclusionsEditorProps) {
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)

    try {
      const nextState = await service.addExclusion(giverId, receiverId)
      onStateChange(nextState)
      setGiverId('')
      setReceiverId('')
      toast.success('Исключение добавлено')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось добавить исключение')
    } finally {
      setBusy(false)
    }
  }

  async function removeExclusion(exclusionId: string) {
    setBusy(true)
    try {
      const nextState = await service.removeExclusion(exclusionId)
      onStateChange(nextState)
      toast.success('Исключение удалено')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось удалить исключение')
    } finally {
      setBusy(false)
    }
  }

  const canAdd = isSetup && state.participants.length >= 2 && giverId && receiverId && giverId !== receiverId

  return (
    <Card className="border-white/70 bg-card/95 shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle>Исключения</CardTitle>
          <Badge variant="secondary">{state.exclusions.length}</Badge>
        </div>
        <CardDescription>
          Запрет действует в обе стороны: «А не дарит Б» — значит, и Б не дарит А
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {isSetup ? (
          <form className="grid gap-3 sm:grid-cols-[1fr_auto_1fr_auto] sm:items-end" onSubmit={handleSubmit}>
            <div className="space-y-2">
              <span className="text-sm font-medium leading-none">Кто не дарит</span>              <Select value={giverId} onValueChange={setGiverId} disabled={state.participants.length < 2}>
                <SelectTrigger className="w-full" aria-label="Кто не дарит">
                  <SelectValue placeholder="Выберите участника" />
                </SelectTrigger>
                <SelectContent>
                  {state.participants.map((participant) => (
                    <SelectItem key={participant.id} value={participant.id}>
                      {participant.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <ArrowLeftRight className="mx-auto size-4 text-muted-foreground" aria-hidden="true" />
            <div className="space-y-2">
              <span className="text-sm font-medium leading-none">Кому не дарит</span>
              <Select value={receiverId} onValueChange={setReceiverId} disabled={state.participants.length < 2}>
                <SelectTrigger className="w-full" aria-label="Кому не дарит">
                  <SelectValue placeholder="Выберите участника" />
                </SelectTrigger>
                <SelectContent>
                  {state.participants.map((participant) => (
                    <SelectItem key={participant.id} value={participant.id}>
                      {participant.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={!canAdd || busy}>
              <Plus className="size-4" />
              Добавить
            </Button>
          </form>
        ) : (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            После жеребьёвки список исключений заблокирован.
          </p>
        )}

        {state.exclusions.length > 0 ? (
          <ul className="divide-y rounded-lg border">
            {state.exclusions.map((exclusion) => (
              <li key={exclusion.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2 text-sm">
                  <span className="truncate font-medium">{participantName(exclusion.giverId)}</span>
                  <ArrowLeftRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{participantName(exclusion.receiverId)}</span>
                </div>
                {isSetup ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Удалить исключение"
                    onClick={() => removeExclusion(exclusion.id)}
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
            Исключений пока нет. Можно запретить подарки внутри пары — запрет сработает в обе стороны.
          </div>
        )}
      </CardContent>
    </Card>
  )
}

import { useState } from 'react'
import type { FormEvent } from 'react'
import { Check, Copy, Link2, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { copyText, participantLink } from '@/lib/clipboard'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

interface ParticipantsManagerProps {
  state: AdminState
  service: AppService
  onStateChange: (state: AdminState) => void
}

export function ParticipantsManager({ state, service, onStateChange }: ParticipantsManagerProps) {
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const isSetup = state.game.status === 'setup'

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)

    try {
      const nextState = await service.addParticipant({
        name,
        contact: contact.trim() || null,
      })
      onStateChange(nextState)
      setName('')
      setContact('')
      toast.success('Участник добавлен')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось добавить участника')
    } finally {
      setBusy(false)
    }
  }

  async function handleCopy(token: string, participantName: string) {
    try {
      await copyText(participantLink(token))
      toast.success(`Ссылка для ${participantName} скопирована`)
    } catch {
      toast.error('Не удалось скопировать ссылку')
    }
  }

  async function handleCopyAll() {
    const links = state.participants
      .map((participant) => `${participant.name}: ${participantLink(participant.token)}`)
      .join('\n')

    try {
      await copyText(links)
      toast.success('Все персональные ссылки скопированы')
    } catch {
      toast.error('Не удалось скопировать ссылки')
    }
  }

  async function confirmDelete() {
    if (!deleteId) {
      return
    }

    setBusy(true)
    try {
      const nextState = await service.removeParticipant(deleteId)
      onStateChange(nextState)
      toast.success('Участник удалён')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось удалить участника')
    } finally {
      setBusy(false)
      setDeleteId(null)
    }
  }

  const participantToDelete = state.participants.find((participant) => participant.id === deleteId)

  return (
    <Card className="border-white/70 bg-card/95 shadow-sm">
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <CardTitle>Участники</CardTitle>
            <Badge variant="secondary">{state.participants.length}</Badge>
          </div>
          <CardDescription>
            Персональная ссылка открывает страницу без регистрации
          </CardDescription>
        </div>
        {state.participants.length > 0 ? (
          <Button variant="outline" size="sm" onClick={handleCopyAll}>
            <Link2 className="size-4" />
            Копировать все
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-5">
        {isSetup ? (
          <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={handleAdd}>
            <div className="space-y-2">
              <Label htmlFor="participant-name">Имя</Label>
              <Input
                id="participant-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Например, Лёша"
                maxLength={80}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="participant-contact">Контакт, необязательно</Label>
              <Input
                id="participant-contact"
                value={contact}
                onChange={(event) => setContact(event.target.value)}
                placeholder="@username"
                maxLength={120}
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={busy}>
                <Plus className="size-4" />
                Добавить
              </Button>
            </div>
          </form>
        ) : (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            Жеребьёвка проведена, поэтому состав участников заблокирован. Для редактирования
            сначала сбросьте результат.
          </p>
        )}

        {state.participants.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Участник</TableHead>
                  <TableHead className="hidden md:table-cell">Контакт</TableHead>
                  <TableHead className="text-right">Действия</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {state.participants.map((participant) => (
                  <TableRow key={participant.id}>
                    <TableCell>
                      <div className="font-medium">{participant.name}</div>
                      <div className="mt-1 max-w-56 truncate text-xs text-muted-foreground md:hidden">
                        {participant.contact || '—'}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">
                      {participant.contact || '—'}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label={`Скопировать ссылку для ${participant.name}`}
                          onClick={() => handleCopy(participant.token, participant.name)}
                        >
                          <Copy className="size-4" />
                        </Button>
                        {isSetup ? (
                          <Button
                            variant="outline"
                            size="icon"
                            aria-label={`Удалить ${participant.name}`}
                            onClick={() => setDeleteId(participant.id)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        ) : (
                          <span className="flex size-9 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
                            <Check className="size-4" />
                          </span>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            Пока нет участников. Добавьте минимум трёх человек, чтобы запустить жеребьёвку.
          </div>
        )}
      </CardContent>

      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить участника?</AlertDialogTitle>
            <AlertDialogDescription>
              {participantToDelete
                ? `${participantToDelete.name} и связанные с ним исключения будут удалены.`
                : 'Участник будет удалён.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} disabled={busy}>
              {busy ? 'Удаляем…' : 'Удалить'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

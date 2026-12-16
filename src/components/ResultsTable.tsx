import { Check, Eye, Minus } from 'lucide-react'

import type { AdminState } from '@/types'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

interface ResultsTableProps {
  state: AdminState
}

function StatusBadge({ active, label }: { active: boolean; label: string }) {
  return (
    <Badge variant={active ? 'default' : 'secondary'} className="gap-1.5">
      {active ? <Check className="size-3" /> : <Minus className="size-3" />}
      {label}
    </Badge>
  )
}

export function ResultsTable({ state }: ResultsTableProps) {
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
                  return (
                    <TableRow key={assignment.id}>
                      <TableCell className="font-medium">{assignment.giverName}</TableCell>
                      <TableCell>{assignment.receiverName}</TableCell>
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
    </Card>
  )
}

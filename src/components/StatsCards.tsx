import { Eye, Link2, Shuffle, Users } from 'lucide-react'

import { Card, CardContent } from '@/components/ui/card'
import type { AdminState } from '@/types'

interface StatsCardsProps {
  state: AdminState
}

export function StatsCards({ state }: StatsCardsProps) {
  const cards = [
    {
      label: 'Участников',
      value: String(state.stats.totalParticipants),
      icon: Users,
    },
    {
      label: 'Распределено',
      value: `${state.stats.assigned}/${state.stats.totalParticipants}`,
      icon: Shuffle,
    },
    {
      label: 'Открыли ссылку',
      value: `${state.stats.linksOpened}/${state.stats.totalParticipants}`,
      icon: Link2,
    },
    {
      label: 'Посмотрели получателя',
      value: `${state.stats.recipientsViewed}/${state.stats.totalParticipants}`,
      icon: Eye,
    },
  ]

  return (
    <section aria-label="Статистика игры" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon
        return (
          <Card key={card.label} className="border-white/70 bg-card/90 shadow-sm">
            <CardContent className="flex items-center gap-3 p-4 sm:p-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                <Icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-muted-foreground sm:text-sm">
                  {card.label}
                </p>
                <p className="text-xl font-bold tabular-nums sm:text-2xl">{card.value}</p>
              </div>
            </CardContent>
          </Card>
        )
      })}
    </section>
  )
}

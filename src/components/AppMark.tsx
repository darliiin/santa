import { Gift } from 'lucide-react'

import { cn } from '@/lib/utils'

export function AppMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm',
        className,
      )}
      aria-hidden="true"
    >
      <Gift className="size-5" strokeWidth={2.2} />
    </span>
  )
}

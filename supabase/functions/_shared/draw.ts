export interface DrawPair {
  giverId: string
  receiverId: string
}

export class DrawError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DrawError'
  }
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    const current = result[index]
    result[index] = result[swapIndex]
    result[swapIndex] = current
  }
  return result
}

function randomByte(): number {
  const bytes = new Uint8Array(1)
  crypto.getRandomValues(bytes)
  return bytes[0] / 256
}

/**
 * Полный поиск допустимого распределения. MRV на каждом шаге выбирает
 * дарителя с наименьшим числом доступных получателей, поэтому реальные
 * наборы участников перебираются быстро.
 */
export function drawSecretSanta(
  participantIds: readonly string[],
  exclusions: ReadonlyArray<readonly [string, string]>,
): Map<string, string> {
  const participants = [...new Set(participantIds)]
  const knownIds = new Set(participants)

  if (participants.length < 2) {
    throw new DrawError('Для жеребьёвки нужно как минимум два участника')
  }

  const restricted = new Set<string>()
  for (const [giverId, receiverId] of exclusions) {
    if (!knownIds.has(giverId) || !knownIds.has(receiverId)) {
      throw new DrawError('В исключениях есть неизвестный участник')
    }
    restricted.add(`${giverId}->${receiverId}`)
  }

  const remaining = new Set(participants)
  const usedReceivers = new Set<string>()
  const assignments = new Map<string, string>()

  const candidatesFor = (giverId: string): string[] =>
    participants.filter(
      (receiverId) =>
        receiverId !== giverId &&
        !usedReceivers.has(receiverId) &&
        !restricted.has(`${giverId}->${receiverId}`),
    )

  const search = (): boolean => {
    if (remaining.size === 0) {
      return true
    }

    let selectedGiver: string | undefined
    let selectedCandidates: string[] = []

    for (const giverId of remaining) {
      const candidates = candidatesFor(giverId)
      if (candidates.length === 0) {
        return false
      }
      if (!selectedGiver || candidates.length < selectedCandidates.length) {
        selectedGiver = giverId
        selectedCandidates = candidates
      }
    }

    if (!selectedGiver) {
      return false
    }

    remaining.delete(selectedGiver)
    for (const receiverId of shuffle(selectedCandidates, randomByte)) {
      assignments.set(selectedGiver, receiverId)
      usedReceivers.add(receiverId)

      if (search()) {
        return true
      }

      assignments.delete(selectedGiver)
      usedReceivers.delete(receiverId)
    }

    remaining.add(selectedGiver)
    return false
  }

  if (!search()) {
    throw new DrawError('Не удалось найти распределение с такими исключениями')
  }

  return assignments
}

export function assignmentsToPairs(assignments: ReadonlyMap<string, string>): DrawPair[] {
  return [...assignments].map(([giverId, receiverId]) => ({ giverId, receiverId }))
}

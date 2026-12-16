import { describe, expect, it } from 'vitest'

import { drawSecretSanta, DrawError, validateAssignments } from './draw'

const fixedRandom = () => 0.42

describe('drawSecretSanta', () => {
  it('распределяет 15 участников без исключений', () => {
    const participants = Array.from({ length: 15 }, (_, index) => `p-${index + 1}`)
    const result = drawSecretSanta(participants, [], [], fixedRandom)

    expect(result.size).toBe(15)
    expect(validateAssignments(result, [])).toBe(true)
  })

  it('применяет исключение в обе стороны: «А не дарит Б» закрывает и обратную пару', () => {
    const participants = ['lesha', 'natasha', 'dasha', 'shamil']
    const exclusions = [['lesha', 'natasha']] as const
    const result = drawSecretSanta(participants, exclusions, [], fixedRandom)

    expect(result.get('lesha')).not.toBe('natasha')
    expect(result.get('natasha')).not.toBe('lesha')
    expect(validateAssignments(result, exclusions)).toBe(true)
  })

  it('учитывает явно заданные взаимные исключения', () => {
    const participants = ['lesha', 'natasha', 'dasha', 'shamil']
    const exclusions = [
      ['lesha', 'natasha'],
      ['natasha', 'lesha'],
      ['dasha', 'shamil'],
    ] as const
    const result = drawSecretSanta(participants, exclusions, [], fixedRandom)

    expect(result.get('lesha')).not.toBe('natasha')
    expect(result.get('natasha')).not.toBe('lesha')
    expect(result.get('dasha')).not.toBe('shamil')
    expect(validateAssignments(result, exclusions)).toBe(true)
  })

  it('сохраняет фиксированные пары и раздаёт остальных вокруг них', () => {
    const participants = ['tanya', 'ira', 'oleg', 'anna', 'max']
    const pins = [['tanya', 'ira']] as const
    const result = drawSecretSanta(participants, [], pins, fixedRandom)

    expect(result.get('tanya')).toBe('ira')
    expect(validateAssignments(result, [])).toBe(true)
  })

  it('фиксированные пары сочетаются с исключениями', () => {
    const participants = ['tanya', 'ira', 'oleg', 'anna', 'max']
    const exclusions = [['oleg', 'anna']] as const
    const pins = [['tanya', 'ira']] as const
    const result = drawSecretSanta(participants, exclusions, pins, fixedRandom)

    expect(result.get('tanya')).toBe('ira')
    expect(result.get('oleg')).not.toBe('anna')
    expect(result.get('anna')).not.toBe('oleg')
    expect(validateAssignments(result, exclusions)).toBe(true)
  })

  it('отклоняет фиксированную пару, нарушающую исключение', () => {
    const participants = ['a', 'b', 'c']
    const exclusions = [['a', 'b']] as const
    const pins = [['a', 'b']] as const

    expect(() => drawSecretSanta(participants, exclusions, pins, fixedRandom)).toThrow(
      'Фиксированная пара нарушает исключение',
    )
  })

  it('отклоняет повторного дарителя или получателя в пинах', () => {
    const participants = ['a', 'b', 'c', 'd']
    const pins = [
      ['a', 'b'],
      ['a', 'c'],
    ] as const

    expect(() => drawSecretSanta(participants, [], pins, fixedRandom)).toThrow(
      'Участник уже зафиксирован как даритель',
    )
  })

  it('каждый участник дарит и получает ровно один подарок', () => {
    const participants = ['a', 'b', 'c', 'd', 'e']
    const result = drawSecretSanta(participants, [], [], fixedRandom)
    const receivers = [...result.values()]

    expect([...result.keys()].sort()).toEqual([...participants].sort())
    expect(new Set(receivers).size).toBe(participants.length)
  })

  it('не назначает участника самому себе', () => {
    const participants = ['a', 'b', 'c']
    const result = drawSecretSanta(participants, [], [], fixedRandom)

    for (const [giver, receiver] of result) {
      expect(receiver).not.toBe(giver)
    }
  })

  it('сообщает о невозможном распределении', () => {
    const participants = ['a', 'b', 'c', 'd']
    const exclusions = [
      ['a', 'b'],
      ['b', 'a'],
      ['b', 'd'],
      ['c', 'a'],
      ['c', 'b'],
      ['d', 'b'],
      ['d', 'c'],
    ] as const

    expect(() => drawSecretSanta(participants, exclusions, [], fixedRandom)).toThrow(DrawError)
    expect(() => drawSecretSanta(participants, exclusions, [], fixedRandom)).toThrow(
      'Не удалось найти распределение',
    )
  })

  it('отклоняет исключения для неизвестных участников', () => {
    expect(() => drawSecretSanta(['a', 'b'], [['a', 'x']], [], fixedRandom)).toThrow(DrawError)
  })
})

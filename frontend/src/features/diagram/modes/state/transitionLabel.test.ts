import { describe, expect, it } from 'vitest'
import { transitionLabel } from './transitionLabel'

const t = (over: Record<string, string | null>) => ({ name: 'turnOn', ...over })

describe('transitionLabel', () => {
  it('writes trigger [guard] / effect', () => {
    expect(
      transitionLabel(t({ trigger: 'Switch', guard: 'powerOk', effect: 'beep' })),
    ).toBe('Switch [powerOk] / beep')
  })
  it('writes the partial forms', () => {
    expect(transitionLabel(t({ trigger: 'Switch' }))).toBe('Switch')
    expect(transitionLabel(t({ guard: 'g' }))).toBe('[g]')
    expect(transitionLabel(t({ effect: 'beep' }))).toBe('/ beep')
    expect(transitionLabel(t({ trigger: 'Switch', effect: 'beep' }))).toBe('Switch / beep')
    expect(transitionLabel(t({ trigger: 'Switch', guard: 'g' }))).toBe('Switch [g]')
  })
  it('falls back to the name, and is empty for tN and entry_*', () => {
    expect(transitionLabel(t({}))).toBe('turnOn')
    expect(transitionLabel({ name: 't1' })).toBe('')
    expect(transitionLabel({ name: 't12', trigger: null })).toBe('')
    expect(transitionLabel({ name: 'entry_Off' }, true)).toBe('')
  })
  it('keeps a user transition named entry_foo, decided by the source state', () => {
    expect(transitionLabel({ name: 'entry_foo' })).toBe('entry_foo')
    expect(transitionLabel({ name: 'entry_foo' }, true)).toBe('')
  })
  it('lets trigger, guard or effect win over a tN name', () => {
    expect(transitionLabel({ name: 't1', trigger: 'Timeout' })).toBe('Timeout')
  })
})

import { describe, expect, it } from 'vitest'
import type { SemanticElement } from '../../../../api'
import { branchHints, controlKind, isAnonymousControl, isMarker } from './controlNodes'

const el = (extra: Partial<SemanticElement>): SemanticElement => ({
  id: 'A::x',
  kind: 'action',
  name: 'x',
  parentId: 'A',
  typeRef: null,
  sourceId: null,
  targetId: null,
  children: [],
  fileId: 'f',
  ...extra,
})

describe('controlKind', () => {
  it('reads fork, join, merge and decide from the type', () => {
    for (const kind of ['fork', 'join', 'merge', 'decide'] as const) {
      expect(controlKind(el({ typeRef: kind }))).toBe(kind)
    }
  })

  it('reads the older synonyms decision and condition as decide', () => {
    expect(controlKind(el({ typeRef: 'decision' }))).toBe('decide')
    expect(controlKind(el({ typeRef: 'condition' }))).toBe('decide')
  })

  it('matches fork, join and merge exactly, like the backend: a type named Fork is a user type', () => {
    for (const t of ['Fork', 'Join', 'MERGE', 'Merge']) expect(controlKind(el({ typeRef: t }))).toBeNull()
    // The decide spellings of old stay case-insensitive.
    expect(controlKind(el({ typeRef: 'Decide' }))).toBe('decide')
    expect(controlKind(el({ typeRef: 'Decision' }))).toBe('decide')
  })

  it('is null for a plain action, also one with two outgoing successions', () => {
    expect(controlKind(el({ typeRef: null }))).toBeNull()
    expect(controlKind(el({ typeRef: 'Monitor' }))).toBeNull()
  })
})

describe('isMarker and isAnonymousControl', () => {
  it('start and done are markers, control nodes are not', () => {
    expect(isMarker(el({ typeRef: 'start' }))).toBe(true)
    expect(isMarker(el({ name: 'done' }))).toBe(true)
    expect(isMarker(el({ typeRef: 'fork' }))).toBe(false)
  })

  it('a generated name is anonymous', () => {
    for (const name of ['fork1', 'join12', 'merge1', 'decide2']) {
      expect(isAnonymousControl(el({ name }))).toBe(true)
    }
    for (const name of ['again', 'fork', 'rinsed', 'fork1x']) {
      expect(isAnonymousControl(el({ name }))).toBe(false)
    }
  })
})

describe('branchHints', () => {
  const succ = (id: string, source: string, extra: Partial<SemanticElement> = {}) =>
    el({ id, kind: 'succession', name: id, sourceId: source, targetId: 't', ...extra })

  it('gives the first guarded branch yes and the else branch no', () => {
    const hints = branchHints([succ('s1', 'd', { guard: 'ok' }), succ('s2', 'd', { isElse: true })])
    expect(hints.get('s1')).toBe('yes')
    expect(hints.get('s2')).toBe('no')
  })

  it('gives the second of two guarded branches no, when there is no else', () => {
    const hints = branchHints([succ('s1', 'd', { guard: 'a' }), succ('s2', 'd', { guard: 'b' })])
    expect(hints.get('s1')).toBe('yes')
    expect(hints.get('s2')).toBe('no')
  })

  it('leaves further guarded branches and plain successions without a hint', () => {
    const hints = branchHints([
      succ('s1', 'd', { guard: 'a' }),
      succ('s2', 'd', { guard: 'b' }),
      succ('s3', 'd', { isElse: true }),
      succ('s4', 'x'),
    ])
    expect(hints.get('s1')).toBe('yes')
    expect(hints.has('s2')).toBe(false)
    expect(hints.get('s3')).toBe('no')
    expect(hints.has('s4')).toBe(false)
  })
})

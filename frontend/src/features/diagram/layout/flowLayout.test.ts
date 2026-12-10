import type { Edge } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { feedbackEdgeIds } from './flowLayout'

const e = (source: string, target: string, id = `${source}>${target}`): Edge => ({ id, source, target })

const CHARGE: Edge[] = [
  e('start', 'connectCharger'),
  e('connectCharger', 'negotiateSession'),
  e('negotiateSession', 'transferEnergy'),
  e('transferEnergy', 'reportCharge'),
  e('reportCharge', 'pluggedIn'),
  e('pluggedIn', 'transferEnergy'),
  e('pluggedIn', 'endSession'),
  e('endSession', 'done'),
]

describe('feedbackEdgeIds', () => {
  it('marks only the edge back to the loop head, whatever the edge order', () => {
    const reversed = [...CHARGE].reverse()
    const rotated = [...CHARGE.slice(3), ...CHARGE.slice(0, 3)]
    for (const edges of [CHARGE, reversed, rotated]) {
      expect([...feedbackEdgeIds(edges, 'start')]).toEqual(['pluggedIn>transferEnergy'])
    }
  })

  it('breaks a cycle that start does not reach', () => {
    const edges = [e('start', 'a'), e('a', 'done'), e('x', 'y'), e('y', 'x')]
    expect([...feedbackEdgeIds(edges, 'start')]).toEqual(['y>x'])
    const order = new Map([['y>x', 0], ['x>y', 1], ['start>a', 2], ['a>done', 3]])
    expect([...feedbackEdgeIds(edges, 'start', order)]).toEqual(['x>y'])
  })

  it('follows model order in a flow that is not structured', () => {
    const forward = [e('start', 'a'), e('start', 'b'), e('a', 'b'), e('b', 'a')]
    expect([...feedbackEdgeIds(forward, 'start')]).toEqual(['b>a'])
    const reversed = [e('start', 'b'), e('start', 'a'), e('b', 'a'), e('a', 'b')]
    expect([...feedbackEdgeIds(reversed, 'start')]).toEqual(['a>b'])
    // The order map wins over the array order.
    const order = new Map(reversed.map((x, i) => [x.id, i]))
    expect([...feedbackEdgeIds(forward, 'start', order)]).toEqual(['a>b'])
  })

  it('treats a self loop as feedback', () => {
    expect([...feedbackEdgeIds([e('start', 'a'), e('a', 'a')], 'start')]).toEqual(['a>a'])
  })

  it('does not treat converging branches as loops', () => {
    const edges = [e('start', 'g'), e('g', 'a'), e('g', 'b'), e('a', 'done'), e('b', 'done')]
    expect(feedbackEdgeIds(edges, 'start').size).toBe(0)
  })
})

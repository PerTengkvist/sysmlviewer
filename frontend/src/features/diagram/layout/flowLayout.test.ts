import type { Edge, Node } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { feedbackEdgeIds, layoutFlow, layoutFlowTopDown } from './flowLayout'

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

type Pos = Record<string, { x: number; y: number }>

function node(id: string, kind: 'action' | 'decision' | 'start' | 'done' = 'action'): Node {
  const [width, height] = kind === 'decision' ? [90, 90] : kind === 'action' ? [150, 56] : [24, 24]
  return {
    id,
    position: { x: 0, y: 0 },
    style: { width, height },
    data: { isDecision: kind === 'decision', isStart: kind === 'start', isDone: kind === 'done' },
  }
}

const yes = (source: string, target: string): Edge => ({ ...e(source, target), sourceHandle: 'yes' })
const no = (source: string, target: string): Edge => ({ ...e(source, target), sourceHandle: 'no' })

const CHARGE_NODES = [
  node('start', 'start'),
  node('connectCharger'),
  node('negotiateSession'),
  node('transferEnergy'),
  node('reportCharge'),
  node('pluggedIn', 'decision'),
  node('endSession'),
  node('done', 'done'),
]
const CHARGE_EDGES: Edge[] = CHARGE.map((x) =>
  x.id === 'pluggedIn>transferEnergy' ? yes(x.source, x.target) : x.id === 'pluggedIn>endSession' ? no(x.source, x.target) : x,
)

const OPTS = { origin: { x: 300, y: 40 }, layerGap: 40, laneGap: 60 }
const centre = (n: Node, p: Pos[string]) => ({
  x: p.x + Number(n.style!.width) / 2,
  y: p.y + Number(n.style!.height) / 2,
})

function overlaps(nodes: Node[], pos: Pos): [string, string][] {
  const out: [string, string][] = []
  for (const a of nodes) {
    for (const b of nodes) {
      if (a.id >= b.id) continue
      const [pa, pb] = [pos[a.id], pos[b.id]]
      const [wa, ha, wb, hb] = [a, b].flatMap((n) => [Number(n.style!.width), Number(n.style!.height)])
      if (pa.x < pb.x + wb && pb.x < pa.x + wa && pa.y < pb.y + hb && pb.y < pa.y + ha) out.push([a.id, b.id])
    }
  }
  return out
}

describe('layoutFlow', () => {
  const chain = [node('start', 'start'), node('a'), node('b'), node('done', 'done')]
  const chainEdges = [e('start', 'a'), e('a', 'b'), e('b', 'done')]

  it('TD: a chain is one column, centred on origin.x, top to bottom', () => {
    const pos = layoutFlow(chain, chainEdges, 'start', { ...OPTS, dir: 'TD' })
    for (const n of chain) expect(centre(n, pos[n.id]).x).toBe(300)
    expect(pos.start.y).toBe(40)
    expect(pos.a.y).toBeGreaterThan(pos.start.y)
    expect(pos.b.y).toBeGreaterThan(pos.a.y)
    expect(pos.done.y).toBeGreaterThan(pos.b.y)
  })

  it('LR: a chain is one row, centred on origin.y, left to right', () => {
    const pos = layoutFlow(chain, chainEdges, 'start', { ...OPTS, dir: 'LR' })
    for (const n of chain) expect(centre(n, pos[n.id]).y).toBe(40)
    expect(pos.start.x).toBe(300)
    expect(pos.a.x).toBeGreaterThan(pos.start.x)
    expect(pos.b.x).toBeGreaterThan(pos.a.x)
    expect(pos.done.x).toBeGreaterThan(pos.b.x)
  })

  it('yes goes left (TD) or up (LR), else goes right or down', () => {
    const nodes = [node('start', 'start'), node('g', 'decision'), node('y'), node('n'), node('done', 'done')]
    const edges = [e('start', 'g'), yes('g', 'y'), no('g', 'n'), e('y', 'done'), e('n', 'done')]
    const td = layoutFlow(nodes, edges, 'start', { ...OPTS, dir: 'TD' })
    expect(td.y.x).toBeLessThan(td.n.x)
    expect(td.y.y).toBe(td.n.y)
    const lr = layoutFlow(nodes, edges, 'start', { ...OPTS, dir: 'LR' })
    expect(lr.y.y).toBeLessThan(lr.n.y)
    expect(lr.y.x).toBe(lr.n.x)
  })

  for (const dir of ['TD', 'LR'] as const) {
    it(`${dir}: the charge loop runs forward`, () => {
      const pos = layoutFlow(CHARGE_NODES, CHARGE_EDGES, 'start', { ...OPTS, dir })
      const at = (id: string) => (dir === 'TD' ? pos[id].y : pos[id].x)
      const feedback = feedbackEdgeIds(CHARGE_EDGES, 'start')
      for (const edge of CHARGE_EDGES) {
        if (!feedback.has(edge.id)) expect(at(edge.target)).toBeGreaterThan(at(edge.source))
      }
      expect(at('transferEnergy')).toBeLessThan(at('reportCharge'))
      expect(at('reportCharge')).toBeLessThan(at('pluggedIn'))
      expect(at('endSession')).toBeGreaterThan(at('pluggedIn'))
      expect(at('done')).toBeGreaterThan(at('endSession'))
      expect(at('start')).toBe(Math.min(...CHARGE_NODES.map((n) => at(n.id))))
      expect(overlaps(CHARGE_NODES, pos)).toEqual([])
    })
  }

  it('done is last, also when another step ends the flow', () => {
    const nodes = [node('start', 'start'), node('a'), node('b'), node('c'), node('done', 'done')]
    const edges = [e('start', 'a'), e('a', 'b'), e('b', 'c'), e('a', 'done')]
    const pos = layoutFlow(nodes, edges, 'start', { ...OPTS, dir: 'TD' })
    expect(pos.done.y).toBeGreaterThan(pos.c.y + 56 - 1)
    const lr = layoutFlow(nodes, edges, 'start', { ...OPTS, dir: 'LR' })
    expect(lr.done.x).toBeGreaterThan(lr.c.x + 150 - 1)
  })

  it('no two nodes overlap with nested decisions, one with three branches', () => {
    const nodes = [
      node('start', 'start'), node('g', 'decision'), node('h', 'decision'),
      node('a'), node('b'), node('c'), node('d'), node('done', 'done'),
    ]
    const edges = [
      e('start', 'g'), yes('g', 'a'), no('g', 'h'),
      e('h', 'b'), e('h', 'c'), e('h', 'd'),
      e('a', 'done'), e('b', 'done'), e('c', 'done'), e('d', 'done'),
    ]
    for (const dir of ['TD', 'LR'] as const) {
      const pos = layoutFlow(nodes, edges, 'start', { ...OPTS, dir })
      expect(overlaps(nodes, pos)).toEqual([])
    }
  })

  it('layoutFlowTopDown is layoutFlow in TD', () => {
    const a = layoutFlowTopDown(CHARGE_NODES, CHARGE_EDGES, 'start', { centerX: 300, top: 40, rowGap: 40, laneGap: 60 })
    const b = layoutFlow(CHARGE_NODES, CHARGE_EDGES, 'start', { ...OPTS, dir: 'TD' })
    expect(a).toEqual(b)
  })
})

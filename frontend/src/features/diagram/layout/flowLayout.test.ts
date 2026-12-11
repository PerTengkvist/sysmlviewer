import type { Edge, Node } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { feedbackEdgeIds, layoutFlow, layoutFlowTopDown, LOOP_GAP, LOOP_STEP, routeFlowLoops, savedFlowDir, stretchBars } from './flowLayout'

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

  for (const dir of ['TD', 'LR'] as const) {
    it(`${dir}: the ends of a loop are the outermost on the loop side of their layer`, () => {
      // wait shares a layer with the loop source (more) and the loop head (test), see the e2e model.
      const nodes = [
        node('start', 'start'), node('load'), node('test'), node('ok', 'decision'), node('ready'),
        node('report'), node('wait'), node('retry', 'decision'), node('giveUp'),
        node('more', 'decision'), node('done', 'done'),
      ]
      const edges = [
        e('start', 'load'), e('load', 'test'), e('test', 'ok'), yes('ok', 'ready'), no('ok', 'report'),
        e('report', 'wait'), e('wait', 'retry'), yes('retry', 'load'), no('retry', 'giveUp'),
        e('ready', 'more'), yes('more', 'test'), no('more', 'done'), e('giveUp', 'done'),
      ]
      const pos = layoutFlow(nodes, edges, 'start', { ...OPTS, dir })
      const feedback = feedbackEdgeIds(edges, 'start')
      expect(feedback.size).toBe(2)
      const by = new Map(nodes.map((n) => [n.id, n]))
      const along = (id: string) => {
        const c = centre(by.get(id)!, pos[id])
        return dir === 'TD' ? c.y : c.x
      }
      const across = (id: string) => {
        const c = centre(by.get(id)!, pos[id])
        return dir === 'TD' ? c.x : c.y
      }
      const ends = new Set<string>()
      for (const edge of edges) if (feedback.has(edge.id)) [edge.source, edge.target].forEach((i) => ends.add(i))
      for (const end of ends) {
        for (const other of nodes) {
          if (other.id === end || ends.has(other.id)) continue
          if (Math.abs(along(other.id) - along(end)) > 1) continue
          expect(across(other.id), `${other.id} beside ${end}`).toBeLessThan(across(end))
        }
      }
    })
  }

  it('layoutFlowTopDown is layoutFlow in TD', () => {
    const a = layoutFlowTopDown(CHARGE_NODES, CHARGE_EDGES, 'start', { centerX: 300, top: 40, rowGap: 40, laneGap: 60 })
    const b = layoutFlow(CHARGE_NODES, CHARGE_EDGES, 'start', { ...OPTS, dir: 'TD' })
    expect(a).toEqual(b)
  })
})

describe('routeFlowLoops', () => {
  const at = (n: Node, x: number, y: number): Node => ({ ...n, position: { x, y } })
  const offsetOf = (edge: Edge) => (edge as { pathOptions?: { offset?: number } }).pathOptions?.offset ?? 0
  const withHandles = (edge: Edge, sourceHandle: string, targetHandle: string): Edge => ({
    ...edge,
    sourceHandle,
    targetHandle,
  })

  // TD: a chain down x = 0..150, with a step in a right-hand lane beside it.
  const tdNodes = [
    at(node('a'), 0, 0),
    at(node('b'), 0, 100),
    at(node('side'), 260, 100),
    at(node('c'), 0, 200),
    at(node('g', 'decision'), 30, 300),
  ]
  const tdEdges = [
    withHandles(e('a', 'b'), 'bottom', 'top'),
    withHandles(e('b', 'c'), 'bottom', 'top'),
    withHandles(e('c', 'g'), 'bottom', 'in-top'),
    withHandles(e('g', 'a'), 'out-left', 'top'),
  ]

  it('TD: a loop leaves on the right of an action and of a decision and enters on the right', () => {
    const feedback = new Set(['g>a'])
    const loop = routeFlowLoops(tdNodes, tdEdges, feedback, 'TD').find((x) => x.id === 'g>a')!
    expect(loop).toMatchObject({ sourceHandle: 'out-right', targetHandle: 'in-right', type: 'smoothstep' })
    expect((loop.data as { feedback?: boolean }).feedback).toBe(true)
    const fromAction = routeFlowLoops(
      tdNodes,
      [...tdEdges, withHandles(e('c', 'b', 'c>b'), 'bottom', 'top')],
      new Set(['c>b']),
      'TD',
    ).find((x) => x.id === 'c>b')!
    expect(fromAction).toMatchObject({ sourceHandle: 'out', targetHandle: 'in-right' })
  })

  it('LR: a loop leaves at the bottom and enters at the bottom', () => {
    const nodes = [at(node('a'), 0, 0), at(node('b'), 200, 0), at(node('g', 'decision'), 400, -17)]
    const edges = [
      withHandles(e('a', 'b'), 'out', 'in'),
      withHandles(e('b', 'g'), 'out', 'in-left'),
      withHandles(e('g', 'a'), 'out-top', 'in'),
      withHandles(e('b', 'a', 'b>a'), 'out', 'in'),
    ]
    const routed = routeFlowLoops(nodes, edges, new Set(['g>a', 'b>a']), 'LR')
    expect(routed.find((x) => x.id === 'g>a')).toMatchObject({ sourceHandle: 'out-bottom', targetHandle: 'in-bottom' })
    expect(routed.find((x) => x.id === 'b>a')).toMatchObject({ sourceHandle: 'bottom', targetHandle: 'in-bottom' })
  })

  it('the other branch of a looping decision goes straight on', () => {
    const forward = withHandles({ ...e('g', 'done'), sourceHandle: 'no' }, 'out-right', 'top')
    const nodes = [...tdNodes, at(node('done', 'done'), 70, 420)]
    const td = routeFlowLoops(nodes, [...tdEdges, withHandles(forward, 'out-right', 'top')], new Set(['g>a']), 'TD')
    expect(td.find((x) => x.id === 'g>done')!.sourceHandle).toBe('out-bottom')
    const lr = routeFlowLoops(nodes, [...tdEdges, withHandles(forward, 'out-bottom', 'in')], new Set(['g>a']), 'LR')
    expect(lr.find((x) => x.id === 'g>done')!.sourceHandle).toBe('out-right')
  })

  it('leaves the edges it is told to keep as they are, loops and the branch beside a loop', () => {
    const forward = withHandles({ ...e('g', 'done'), sourceHandle: 'no' }, 'out-right', 'top')
    const nodes = [...tdNodes, at(node('done', 'done'), 70, 420)]
    const edges = [...tdEdges, forward]
    const kept = routeFlowLoops(nodes, edges, new Set(['g>a']), 'TD', new Set(['g>done']))
    expect(kept.find((x) => x.id === 'g>done')).toEqual(forward)
    expect(kept.find((x) => x.id === 'g>a')).toMatchObject({ targetHandle: 'in-right' })
    // A kept loop edge is not a loop: no corridor, and the decision's other branch stays too.
    const none = routeFlowLoops(nodes, edges, new Set(['g>a']), 'TD', new Set(['g>a', 'g>done']))
    expect(none).toEqual(edges)
  })

  it('TD: the corridor lies right of every node in the loop band, by LOOP_GAP', () => {
    const loop = routeFlowLoops(tdNodes, tdEdges, new Set(['g>a']), 'TD').find((x) => x.id === 'g>a')!
    const widest = Math.max(...tdNodes.map((n) => n.position.x + Number(n.style!.width)))
    const sx = 30 + 90 // decision right tip
    const tx = 150
    expect(Math.max(sx, tx) + offsetOf(loop)).toBeGreaterThanOrEqual(widest + LOOP_GAP)
  })

  it('LR: the corridor lies below every node in the loop band, by LOOP_GAP', () => {
    const nodes = [
      at(node('a'), 0, 0),
      at(node('side'), 200, 140),
      at(node('b'), 200, 0),
      at(node('c'), 400, 0),
    ]
    const edges = [withHandles(e('c', 'a'), 'out', 'in')]
    const loop = routeFlowLoops(nodes, edges, new Set(['c>a']), 'LR')[0]
    const lowest = Math.max(...nodes.map((n) => n.position.y + Number(n.style!.height)))
    expect(Math.max(56, 56) + offsetOf(loop)).toBeGreaterThanOrEqual(lowest + LOOP_GAP)
  })

  it('an inner loop lies nearer than the loop around it', () => {
    const nodes = [at(node('a'), 0, 0), at(node('b'), 0, 100), at(node('c'), 0, 200), at(node('d'), 0, 300)]
    const edges = [
      withHandles(e('a', 'b'), 'bottom', 'top'),
      withHandles(e('b', 'c'), 'bottom', 'top'),
      withHandles(e('c', 'd'), 'bottom', 'top'),
      withHandles(e('c', 'b', 'c>b'), 'bottom', 'top'),
      withHandles(e('d', 'a', 'd>a'), 'bottom', 'top'),
    ]
    const routed = routeFlowLoops(nodes, edges, new Set(['c>b', 'd>a']), 'TD')
    const inner = offsetOf(routed.find((x) => x.id === 'c>b')!)
    const outer = offsetOf(routed.find((x) => x.id === 'd>a')!)
    expect(outer - inner).toBeGreaterThanOrEqual(LOOP_STEP)
  })

  it('returns edges that are not loops unchanged', () => {
    const routed = routeFlowLoops(tdNodes, tdEdges, new Set(['g>a']), 'TD')
    expect(routed.filter((x) => x.id !== 'g>a')).toEqual(tdEdges.filter((x) => x.id !== 'g>a'))
  })

  it('crossing loops get corridors of their own', () => {
    const nodes = ['a', 'b', 'c', 'd'].map((id, i) => at(node(id), 0, i * 100))
    const edges = [
      withHandles(e('a', 'b'), 'bottom', 'top'),
      withHandles(e('b', 'c'), 'bottom', 'top'),
      withHandles(e('c', 'd'), 'bottom', 'top'),
      withHandles(e('c', 'a', 'c>a'), 'bottom', 'top'),
      withHandles(e('d', 'b', 'd>b'), 'bottom', 'top'),
    ]
    const routed = routeFlowLoops(nodes, edges, new Set(['c>a', 'd>b']), 'TD')
    const first = offsetOf(routed.find((x) => x.id === 'c>a')!)
    const second = offsetOf(routed.find((x) => x.id === 'd>b')!)
    expect(Math.abs(first - second)).toBeGreaterThanOrEqual(LOOP_STEP)
    const lr = routeFlowLoops(
      nodes.map((n, i) => at(n, i * 200, 0)),
      edges.map((x) => withHandles(x, 'out', 'in')),
      new Set(['c>a', 'd>b']),
      'LR',
    )
    expect(Math.abs(offsetOf(lr.find((x) => x.id === 'c>a')!) - offsetOf(lr.find((x) => x.id === 'd>b')!))).toBeGreaterThanOrEqual(LOOP_STEP)
  })
})

describe('savedFlowDir', () => {
  const centers = (m: Record<string, [number, number]>) => (id: string) =>
    m[id] ? { x: m[id][0], y: m[id][1] } : undefined

  it('is TD when the edges mostly run down, LR when they mostly run right', () => {
    const edges = [e('a', 'b'), e('b', 'c')]
    expect(savedFlowDir(centers({ a: [0, 0], b: [10, 100], c: [0, 200] }), edges, new Set())).toBe('TD')
    expect(savedFlowDir(centers({ a: [0, 0], b: [100, 10], c: [200, 0] }), edges, new Set())).toBe('LR')
  })

  it('does not count a loop edge, and is null when nothing runs anywhere', () => {
    const pos = centers({ a: [0, 0], b: [0, 100] })
    // The loop edge runs up the whole way, and would make this TD.
    const loop = [e('a', 'b'), e('b', 'a', 'back')]
    const wide = centers({ a: [0, 0], b: [100, 0] })
    expect(savedFlowDir(centers({ a: [0, 0], b: [100, 50] }), [e('a', 'b'), e('c', 'a', 'back')], new Set(['back']))).toBe('LR')
    expect(savedFlowDir(wide, loop, new Set(['a>b', 'back']))).toBeNull()
    expect(savedFlowDir(pos, [], new Set())).toBeNull()
  })

  it('does not count the edges of a bar, which run sideways whatever the flow does', () => {
    const at: Record<string, { x: number; y: number }> = {
      a: { x: 0, y: 0 }, bar: { x: 0, y: 60 }, l: { x: -400, y: 120 }, r: { x: 400, y: 120 },
    }
    const edges = [e('a', 'bar'), e('bar', 'l'), e('bar', 'r')]
    expect(savedFlowDir((id) => at[id], edges, new Set())).toBe('LR')
    const wide = (id: string) => (id === 'bar' ? ('TD' as const) : undefined)
    const more = [...edges, e('l', 'z')]
    const withZ = { ...at, z: { x: -400, y: 220 } }
    expect(savedFlowDir((id) => withZ[id], more, new Set(), wide)).toBe('TD')
  })

  it('takes the direction of the bars when every edge touches one', () => {
    // start > fork > a, b > join > done: all edges are at a bar.
    const at: Record<string, { x: number; y: number }> = {
      s: { x: 0, y: 0 }, f: { x: 0, y: 60 }, a: { x: -200, y: 120 }, b: { x: 200, y: 120 },
      j: { x: 0, y: 180 }, d: { x: 0, y: 240 },
    }
    const edges = [e('s', 'f'), e('f', 'a'), e('f', 'b'), e('a', 'j'), e('b', 'j'), e('j', 'd')]
    const bars = (dir: 'TD' | 'LR' | null) => (id: string) => (id === 'f' || id === 'j' ? dir : undefined)
    expect(savedFlowDir((id) => at[id], edges, new Set(), bars('TD'))).toBe('TD')
    const flipped = Object.fromEntries(Object.entries(at).map(([k, v]) => [k, { x: v.y, y: v.x }]))
    expect(savedFlowDir((id) => flipped[id], edges, new Set(), bars('LR'))).toBe('LR')
    // A bar that says nothing (a square box) leaves it open.
    expect(savedFlowDir((id) => at[id], edges, new Set(), bars(null))).toBeNull()
  })

  it('skips an edge with an end that has no position', () => {
    expect(savedFlowDir(centers({ a: [0, 0] }), [e('a', 'b')], new Set())).toBeNull()
  })
})


describe('fork and join', () => {
  /** A bar across the flow: wide in TD, tall in LR. */
  const bar = (id: string, controlKind: 'fork' | 'join', dir: 'TD' | 'LR'): Node => ({
    id,
    position: { x: 0, y: 0 },
    style: dir === 'TD' ? { width: 80, height: 8 } : { width: 8, height: 80 },
    data: { controlKind },
  })
  const diamond = (id: string): Node => ({
    id,
    position: { x: 0, y: 0 },
    style: { width: 48, height: 48 },
    data: { controlKind: 'merge' },
  })
  const nodesOf = (dir: 'TD' | 'LR', branches: string[]): Node[] => [
    node('start', 'start'),
    bar('fork', 'fork', dir),
    ...branches.map((b) => node(b)),
    bar('join', 'join', dir),
    node('done', 'done'),
  ]
  const edgesOf = (branches: string[]): Edge[] => [
    e('start', 'fork'),
    ...branches.map((b) => e('fork', b)),
    ...branches.map((b) => e(b, 'join')),
    e('join', 'done'),
  ]
  const mid = (n: Node, p: Pos[string], axis: 'x' | 'y') =>
    axis === 'x' ? centre(n, p).x : centre(n, p).y

  for (const dir of ['TD', 'LR'] as const) {
    const cross = dir === 'TD' ? 'x' : 'y'
    const along = dir === 'TD' ? 'y' : 'x'

    it(`${dir}: the branches of a fork lie side by side, symmetric about the fork`, () => {
      for (const branches of [['a', 'b'], ['a', 'b', 'c']]) {
        const nodes = nodesOf(dir, branches)
        const pos = layoutFlow(nodes, edgesOf(branches), 'start', { ...OPTS, dir })
        const by = (id: string) => nodes.find((n) => n.id === id)!
        const forkMid = mid(by('fork'), pos.fork, cross)
        const mids = branches.map((b) => mid(by(b), pos[b], cross))
        // One layer: the same place along the flow.
        for (const b of branches) expect(pos[b][along]).toBe(pos[branches[0]][along])
        expect(new Set(mids).size).toBe(branches.length)
        expect(Math.min(...mids) + Math.max(...mids)).toBeCloseTo(2 * forkMid)
        expect(overlaps(nodes, pos)).toEqual([])
      }
    })

    it(`${dir}: a join is centred on its branches and comes after them`, () => {
      const branches = ['a', 'b', 'c']
      const nodes = nodesOf(dir, branches)
      const pos = layoutFlow(nodes, edgesOf(branches), 'start', { ...OPTS, dir })
      const by = (id: string) => nodes.find((n) => n.id === id)!
      const mids = branches.map((b) => mid(by(b), pos[b], cross))
      expect(mid(by('join'), pos.join, cross)).toBeCloseTo((Math.min(...mids) + Math.max(...mids)) / 2)
      expect(pos.join[along]).toBeGreaterThan(pos.a[along])
    })

    it(`${dir}: a bar is stretched to cover the midpoints of its branches, plus 40`, () => {
      const branches = ['a', 'b', 'c']
      const nodes = nodesOf(dir, branches)
      const edges = edgesOf(branches)
      const pos = layoutFlow(nodes, edges, 'start', { ...OPTS, dir })
      const by = (id: string) => nodes.find((n) => n.id === id)!
      const stretched = stretchBars(nodes, edges, pos, dir)
      const mids = branches.map((b) => mid(by(b), pos[b], cross))
      const need = Math.max(...mids) - Math.min(...mids) + 40
      expect(Object.keys(stretched).sort()).toEqual(['fork', 'join'])
      for (const id of ['fork', 'join']) {
        const s = stretched[id]
        const [length, thickness] = dir === 'TD' ? [s.width, s.height] : [s.height, s.width]
        expect(length).toBeCloseTo(need)
        expect(thickness).toBe(8)
        // Centred on the branches, and in the same place along the flow.
        expect((dir === 'TD' ? s.x : s.y) + length / 2).toBeCloseTo((Math.min(...mids) + Math.max(...mids)) / 2)
        expect(dir === 'TD' ? s.y : s.x).toBe(pos[id][along])
      }
    })
  }

  it('a bar that is long enough is not shortened, and other nodes are not touched', () => {
    const nodes = [node('start', 'start'), { ...bar('fork', 'fork', 'TD'), style: { width: 600, height: 8 } }, node('a'), node('b')]
    const edges = [e('start', 'fork'), e('fork', 'a'), e('fork', 'b')]
    const pos = layoutFlow(nodes, edges, 'start', { ...OPTS, dir: 'TD' })
    const stretched = stretchBars(nodes, edges, pos, 'TD')
    expect(Object.keys(stretched)).toEqual(['fork'])
    expect(stretched.fork.width).toBe(600)
    // The length of a bar sets no lane width: the branches are a step and a gap apart.
    expect(Math.abs(centre(nodes[2], pos.a).x - centre(nodes[3], pos.b).x)).toBe(2 * (150 + 60))
  })

  it('a merge is placed like any node with several ways in', () => {
    const nodes = [node('start', 'start'), diamond('m'), node('a'), node('b'), node('done', 'done')]
    const edges = [e('start', 'a'), e('start', 'b'), e('a', 'm'), e('b', 'm'), e('m', 'done')]
    const pos = layoutFlow(nodes, edges, 'start', { ...OPTS, dir: 'TD' })
    expect(centre(nodes[1], pos.m).x).toBeCloseTo((centre(nodes[2], pos.a).x + centre(nodes[3], pos.b).x) / 2)
    expect(pos.m.y).toBeGreaterThan(pos.a.y)
  })

  it('a decide with three guarded branches puts the middle one in the middle lane', () => {
    const nodes = [node('start', 'start'), node('g', 'decision'), node('a'), node('b'), node('c'), node('done', 'done')]
    const edges = [
      e('start', 'g'), yes('g', 'a'), e('g', 'b'), no('g', 'c'),
      e('a', 'done'), e('b', 'done'), e('c', 'done'),
    ]
    const pos = layoutFlow(nodes, edges, 'start', { ...OPTS, dir: 'TD' })
    const x = (id: string) => centre(nodes.find((n) => n.id === id)!, pos[id]).x
    expect(x('a')).toBeLessThan(x('b'))
    expect(x('b')).toBeLessThan(x('c'))
    expect(x('b')).toBeCloseTo(x('g'))
    expect(x('a') + x('c')).toBeCloseTo(2 * x('g'))
    expect(overlaps(nodes, pos)).toEqual([])
  })
})

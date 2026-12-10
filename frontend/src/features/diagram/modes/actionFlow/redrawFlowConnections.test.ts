import type { Edge, Node } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { orientEdgeHandles } from '../../layout/dependencyLayout'
import { LOOP_GAP, layoutFlow } from '../../layout/flowLayout'
import { actionFlowLayoutParams } from './buildActionFlowGraph'
import { redrawFlowConnections } from './redrawFlowConnections'

type Kind = 'action' | 'decision' | 'start' | 'done'

function node(id: string, kind: Kind, x = 0, y = 0): Node {
  const [width, height] = kind === 'decision' ? [90, 90] : kind === 'action' ? [150, 56] : [24, 24]
  return {
    id,
    type: 'action',
    position: { x, y },
    style: { width, height },
    data: { label: id, artifactId: id, isStart: kind === 'start', isDone: kind === 'done', isDecision: kind === 'decision', viewMode: 'light' },
  }
}
const e = (source: string, target: string, sourceHandle?: string): Edge => ({
  id: `${source}>${target}`,
  source,
  target,
  sourceHandle,
  type: 'smoothstep',
})
const at = (n: Node, x: number, y: number): Node => ({ ...n, position: { x, y } })
const byId = (edges: Edge[], id: string) => edges.find((x) => x.id === id)!

/** A chain start, a, b, done laid out top-down in one column. */
function column(): { nodes: Node[]; edges: Edge[] } {
  return {
    nodes: [node('start', 'start', 63, 0), at(node('a', 'action'), 0, 100), at(node('b', 'action'), 0, 200), at(node('done', 'done'), 63, 300)],
    edges: [e('start', 'a'), e('a', 'b'), e('b', 'done')],
  }
}
const run = (nodes: Node[], edges: Edge[]) =>
  redrawFlowConnections(nodes, edges, { startId: 'start', order: new Map(edges.map((x, i) => [x.id, i])) })

describe('redrawFlowConnections', () => {
  it('never moves a node', () => {
    const { nodes, edges } = column()
    const frozen = nodes.map((n) => Object.freeze({ ...n, position: Object.freeze({ ...n.position }) })) as Node[]
    const result = run(frozen, edges) as Record<string, unknown>
    expect(Object.keys(result).sort()).toEqual(['edgePatch', 'edges'])
  })

  it('a chain down the page leaves at the bottom and enters at the top', () => {
    const { nodes, edges } = column()
    const out = run(nodes, edges)
    expect(byId(out.edges, 'a>b')).toMatchObject({ sourceHandle: 'bottom', targetHandle: 'top' })
    expect(out.edgePatch['a>b']).toMatchObject({ sourceSide: 'bottom', targetSide: 'top' })
  })

  it('a step dragged beside its predecessor: leaves right, enters left', () => {
    const { nodes, edges } = column()
    const moved = nodes.map((n) => (n.id === 'b' ? at(n, 300, 100) : n))
    const out = run(moved, edges)
    expect(byId(out.edges, 'a>b')).toMatchObject({ sourceHandle: 'out', targetHandle: 'in' })
    expect(out.edgePatch['a>b']).toMatchObject({ sourceSide: 'right', targetSide: 'left' })
  })

  it('a step dragged above its predecessor: leaves top, enters bottom', () => {
    const { nodes, edges } = column()
    const moved = nodes.map((n) => (n.id === 'b' ? at(n, 0, -150) : n))
    const out = run(moved, edges)
    expect(byId(out.edges, 'a>b')).toMatchObject({ sourceHandle: 'out-top', targetHandle: 'in-bottom' })
    expect(out.edgePatch['a>b']).toMatchObject({ sourceSide: 'top', targetSide: 'bottom' })
  })

  it('a step to the left of its predecessor: leaves left, enters right', () => {
    const { nodes, edges } = column()
    const out = run(nodes.map((n) => (n.id === 'b' ? at(n, -400, 100) : n)), edges)
    expect(out.edgePatch['a>b']).toMatchObject({ sourceSide: 'left', targetSide: 'right' })
    expect(byId(out.edges, 'a>b')).toMatchObject({ sourceHandle: 'out-left', targetHandle: 'in-right' })
  })

  it('a diagonal goes along the flow direction when neither axis wins', () => {
    const { nodes, edges } = column()
    const out = run(
      nodes.map((n) => (n.id === 'b' ? at(n, 150, 250) : n.id === 'done' ? at(n, 63, 450) : n)),
      edges,
    )
    // TD flow: the other edges run down.
    expect(out.edgePatch['a>b']).toMatchObject({ sourceSide: 'bottom', targetSide: 'top' })
  })

  describe('loops', () => {
    // start, a, b, g (decision): g loops back to a, else goes on to done.
    const nodes = (): Node[] => [
      node('start', 'start'),
      node('a', 'action'),
      node('b', 'action'),
      node('g', 'decision'),
      node('done', 'done'),
      node('side', 'action'),
    ]
    const edges = (): Edge[] => [
      e('start', 'a'),
      e('a', 'b'),
      e('b', 'g'),
      e('g', 'a', 'yes'),
      e('g', 'done', 'no'),
      e('a', 'side'),
    ]
    const placed = (dir: 'TD' | 'LR') => {
      const ns = nodes()
      const es = edges()
      const pos = layoutFlow(ns, es, 'start', actionFlowLayoutParams(dir, new Map(es.map((x, i) => [x.id, i]))))
      return { ns: ns.map((n) => ({ ...n, position: pos[n.id] })), es }
    }
    const offsetOf = (edge: Edge) => (edge as { pathOptions?: { offset?: number } }).pathOptions?.offset ?? 0

    it('right to right in TD, beside the nodes it spans', () => {
      const { ns, es } = placed('TD')
      const out = run(ns, es)
      const loop = byId(out.edges, 'g>a')
      expect(loop).toMatchObject({ sourceHandle: 'out-right', targetHandle: 'in-right' })
      expect(out.edgePatch['g>a']).toMatchObject({ sourceSide: 'right', targetSide: 'right' })
      const g = ns.find((n) => n.id === 'g')!
      const a = ns.find((n) => n.id === 'a')!
      const widest = Math.max(...ns.map((n) => n.position.x + Number(n.style!.width)))
      const ends = Math.max(g.position.x + 90, a.position.x + 150)
      expect(ends + offsetOf(loop)).toBeGreaterThanOrEqual(widest + LOOP_GAP)
      // The decision's other branch does not take the loop's side.
      expect(out.edgePatch['g>done']!.sourceSide).not.toBe('right')
    })

    it('bottom to bottom in LR, beside the nodes it spans', () => {
      const { ns, es } = placed('LR')
      const out = run(ns, es)
      const loop = byId(out.edges, 'g>a')
      expect(loop).toMatchObject({ sourceHandle: 'out-bottom', targetHandle: 'in-bottom' })
      expect(out.edgePatch['g>a']).toMatchObject({ sourceSide: 'bottom', targetSide: 'bottom' })
      const lowest = Math.max(...ns.map((n) => n.position.y + Number(n.style!.height)))
      const g = ns.find((n) => n.id === 'g')!
      const a = ns.find((n) => n.id === 'a')!
      const ends = Math.max(g.position.y + 90, a.position.y + 56)
      expect(ends + offsetOf(loop)).toBeGreaterThanOrEqual(lowest + LOOP_GAP)
    })

    it('forgets a corridor an earlier routing left on a line that is no loop now', () => {
      const { ns, es } = placed('TD')
      const stale = es.map((x) => (x.id === 'a>b' ? ({ ...x, pathOptions: { offset: 99 }, data: { feedback: true } } as Edge) : x))
      const out = run(ns, stale)
      const ab = byId(out.edges, 'a>b') as Edge & { pathOptions?: unknown }
      expect(ab.pathOptions).toBeUndefined()
      expect((ab.data as { feedback?: boolean } | undefined)?.feedback).toBeUndefined()
    })
  })

  it('a decision whose branches both lie down-left: one leaves left, the other bottom', () => {
    const nodes = [node('start', 'start', 300, 0), at(node('g', 'decision'), 255, 100), at(node('x', 'action'), 0, 300), at(node('y', 'action'), 80, 400), node('done', 'done', 40, 520)]
    const edges = [e('start', 'g'), e('g', 'x', 'yes'), e('g', 'y', 'no'), e('x', 'done'), e('y', 'done')]
    const out = run(nodes, edges)
    const sides = [out.edgePatch['g>x']!.sourceSide, out.edgePatch['g>y']!.sourceSide]
    expect(new Set(sides).size).toBe(2)
    expect(out.edgePatch['g>y']!.sourceSide).toBe('bottom')
    expect(out.edgePatch['g>x']!.sourceSide).toBe('left')
    expect(byId(out.edges, 'g>x').sourceHandle).toBe('out-left')
    expect(byId(out.edges, 'g>y').sourceHandle).toBe('out-bottom')
  })

  it('the branch that lies most in line with a side keeps it, whatever the model order', () => {
    // y lies almost straight left of the decision, x diagonally down-left: both want left.
    const nodes = [
      node('start', 'start', 288, 0),
      at(node('g', 'decision'), 255, 100),
      at(node('x', 'action'), 25, 250),
      at(node('y', 'action'), -270, 120),
      node('done', 'done', 288, 400),
    ]
    const yes = e('g', 'x', 'yes')
    const no = e('g', 'y', 'no')
    for (const branches of [[yes, no], [no, yes]]) {
      const out = run(nodes, [e('start', 'g'), ...branches, e('x', 'done'), e('y', 'done')])
      expect(out.edgePatch['g>y']!.sourceSide, branches.map((b) => b.id).join()).toBe('left')
      expect(out.edgePatch['g>x']!.sourceSide, branches.map((b) => b.id).join()).toBe('bottom')
    }
  })

  it('has one side pair per succession and nothing else', () => {
    const { nodes, edges } = column()
    const out = run(nodes, edges)
    expect(Object.keys(out.edgePatch).sort()).toEqual(edges.map((x) => x.id).sort())
    for (const [id, patch] of Object.entries(out.edgePatch)) {
      expect(Object.keys(patch).sort()).toEqual(['artifactId', 'sourceSide', 'targetSide'])
      expect(patch.artifactId).toBe(id)
    }
  })

  it('leaves a line alone that would enter start', () => {
    const { nodes, edges } = column()
    const withBack = [...edges, e('b', 'start')]
    const out = run(nodes, withBack)
    expect(out.edgePatch['b>start']).toBeUndefined()
    expect(byId(out.edges, 'b>start')).toEqual(byId(withBack, 'b>start'))
  })

  it('never gives two branches of a decision the same side, also with a loop and a third branch', () => {
    const nodes = [node('start', 'start', 33, 0), at(node('a', 'action'), 0, 100), at(node('g', 'decision'), 30, 200), at(node('x', 'action'), 0, 330), at(node('y', 'action'), 10, 340), at(node('z', 'action'), 20, 350), node('done', 'done')]
    const edges = [e('start', 'a'), e('a', 'g'), e('g', 'a', 'yes'), e('g', 'x'), e('g', 'y'), e('g', 'z')]
    const out = run(nodes, edges)
    const sides = ['g>a', 'g>x', 'g>y', 'g>z'].map((id) => out.edgePatch[id]!.sourceSide)
    expect(new Set(sides).size).toBe(4)
  })

  it('reads the direction from the geometry, not from the handles on the edges', () => {
    const { nodes, edges } = column()
    const lr = orientEdgeHandles(edges, 'LR', nodes)
    const out = run(nodes, lr)
    expect(byId(out.edges, 'a>b')).toMatchObject({ sourceHandle: 'bottom', targetHandle: 'top' })
  })
})

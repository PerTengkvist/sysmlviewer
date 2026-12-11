import { describe, expect, it } from 'vitest'
import type { SemanticElement, ViewPayload } from '../../../../api'
import { BAR_THICKNESS, DECISION_NODE_SIZE, MERGE_NODE_SIZE } from './actionNodeSize'
import { buildActionFlowGraph } from './buildActionFlowGraph'
import { flowHandleSide, flowShape } from './flowHandles'
import { redrawActionFlow } from './redrawActionFlow'
import { redrawFlowConnections } from './redrawFlowConnections'
import type { ActionNodeData } from './ActionNode'

const root = 'C::Wash'

function el(
  name: string,
  kind: SemanticElement['kind'],
  extra: Partial<SemanticElement> = {},
): SemanticElement {
  return {
    id: `${root}::${name}`,
    kind,
    name,
    parentId: root,
    typeRef: null,
    sourceId: null,
    targetId: null,
    children: [],
    fileId: 'f',
    ...extra,
  }
}

type Succ = [from: string, to: string, extra?: Partial<SemanticElement>]

/** The Wash flow: start, fork, spray and sweep, join, merge, inspect, decide, dry, done. */
function wash(extraSuccessions: Succ[] = [], performers = false): ViewPayload {
  const actions = [
    el('start', 'action', { typeRef: 'start' }),
    el('fork1', 'action', { typeRef: 'fork' }),
    el('spray', 'action'),
    el('sweep', 'action'),
    el('rinsed', 'action', { typeRef: 'join' }),
    el('again', 'action', { typeRef: 'merge' }),
    el('inspect', 'action'),
    el('clean', 'action', { typeRef: 'decide' }),
    el('dry', 'action'),
    el('done', 'action', { typeRef: 'done' }),
  ]
  const succ: Succ[] = [
    ['start', 'fork1'],
    ['fork1', 'spray'],
    ['fork1', 'sweep'],
    ['spray', 'rinsed'],
    ['sweep', 'rinsed'],
    ['rinsed', 'again'],
    ['again', 'inspect'],
    ['inspect', 'clean'],
    ['clean', 'dry', { guard: 'spotless' }],
    ['clean', 'again', { isElse: true }],
    ['dry', 'done'],
    ...extraSuccessions,
  ]
  const successions = succ.map(([a, b, extra], i) =>
    el(`succ${i + 1}`, 'succession', { sourceId: `${root}::${a}`, targetId: `${root}::${b}`, ...extra }),
  )
  const all = [...actions, ...successions]
  const semantic: Record<string, SemanticElement> = {
    [root]: { ...el('Wash', 'action', { parentId: 'C' }), id: root, children: all.map((e) => e.id) },
  }
  for (const e of all) semantic[e.id] = e
  return {
    view: { id: 'C::V', name: 'WashFlowView', rootArtifactId: root, parentViewId: null, typeRef: 'ActionFlowView' },
    diagramMode: 'actionFlow',
    semantic,
    visualization: { nodes: {}, edges: {} },
    subdiagrams: [],
    menus: {},
    ...(performers ? { performers: Object.fromEntries(['fork1', 'again', 'clean', 'spray'].map((n) => [`${root}::${n}`, [`${root}::p`]])) } : {}),
  } as ViewPayload
}

const id = (n: string) => `${root}::${n}`

/** start > fork > spray, sweep > join > done: every edge touches a bar (the shape of Washer::rinseFlow). */
function barOnlyFlow(): ViewPayload {
  const view = wash()
  for (const k of Object.keys(view.semantic)) {
    if (k !== root && !/::(start|fork1|spray|sweep|rinsed|done|succ[1-7])$/.test(k)) {
      delete view.semantic[k]
      view.semantic[root].children = view.semantic[root].children.filter((c) => c !== k)
    }
  }
  view.semantic[id('succ6')].targetId = id('done')
  view.semantic[id('succ6')].sourceId = id('rinsed')
  return view
}

describe('buildActionFlowGraph with control nodes', () => {
  it('reopens a saved top-down flow top-down, though its branches lie far apart', () => {
    const view = wash()
    const laid = buildActionFlowGraph(view, 'light', 'TD')
    view.hasViewLayout = true
    for (const n of laid.nodes) {
      view.visualization.nodes[n.id] = {
        artifactId: n.id, x: n.position.x, y: n.position.y, width: Number(n.style!.width),
        height: Number(n.style!.height), symbolRef: 'action', side: null, offset: null,
      }
    }
    // The flow dir is read from the saved positions: TD for the bars lying across.
    const reopened = buildActionFlowGraph(view, 'light', 'LR')
    expect(reopened.nodes.every((n) => (n.data as ActionNodeData).flowDir === 'TD')).toBe(true)
    expect(Number(reopened.nodes.find((n) => n.id === id('fork1'))!.style!.width)).toBe(460)
  })

  it('draws a fork as a bar, not as a decision for its two outgoing successions', () => {
    const { nodes } = buildActionFlowGraph(wash(), 'light', 'TD')
    const fork = nodes.find((n) => n.id === id('fork1'))!
    expect(fork.data).toMatchObject({ controlKind: 'fork', isDecision: false })
    expect(fork.style).toMatchObject({ height: BAR_THICKNESS })
    const join = nodes.find((n) => n.id === id('rinsed'))!
    expect(join.data).toMatchObject({ controlKind: 'join', isDecision: false })
  })

  it('draws merge as the small diamond and decide as the decision diamond with a label', () => {
    const { nodes } = buildActionFlowGraph(wash(), 'light', 'TD')
    const merge = nodes.find((n) => n.id === id('again'))!
    expect(merge.data).toMatchObject({ controlKind: 'merge', isDecision: false })
    expect(merge.style).toMatchObject(MERGE_NODE_SIZE)
    const decide = nodes.find((n) => n.id === id('clean'))!
    expect(decide.data).toMatchObject({ controlKind: 'decide', isDecision: true, label: 'Clean?' })
    expect(decide.style).toMatchObject(DECISION_NODE_SIZE)
  })

  it('gives an anonymous control node no label', () => {
    const { nodes } = buildActionFlowGraph(wash(), 'light', 'TD')
    expect(nodes.find((n) => n.id === id('fork1'))!.data).toMatchObject({ label: '' })
  })

  it('turns the bars across the flow: wide in TD, tall in LR', () => {
    const td = buildActionFlowGraph(wash(), 'light', 'TD').nodes.find((n) => n.id === id('fork1'))!
    const lr = buildActionFlowGraph(wash(), 'light', 'LR').nodes.find((n) => n.id === id('fork1'))!
    expect(Number(td.style!.width)).toBeGreaterThan(Number(td.style!.height))
    expect(Number(lr.style!.height)).toBeGreaterThan(Number(lr.style!.width))
    expect(Number(lr.style!.width)).toBe(BAR_THICKNESS)
  })

  it('stretches a bar over its branches in the flow layout', () => {
    const { nodes } = buildActionFlowGraph(wash(), 'light', 'TD')
    const mid = (n: string) => {
      const node = nodes.find((x) => x.id === id(n))!
      return node.position.x + Number(node.style!.width) / 2
    }
    const fork = nodes.find((n) => n.id === id('fork1'))!
    expect(Number(fork.style!.width)).toBeGreaterThanOrEqual(Math.abs(mid('spray') - mid('sweep')) + 40)
    expect(mid('fork1')).toBeCloseTo((mid('spray') + mid('sweep')) / 2)
    // The branches are in one row.
    expect(nodes.find((n) => n.id === id('spray'))!.position.y).toBe(nodes.find((n) => n.id === id('sweep'))!.position.y)
  })

  it('uses a saved bar size for its length only', () => {
    const view = wash()
    view.hasViewLayout = true
    let y = 0
    for (const e of Object.values(view.semantic)) {
      if (e.kind !== 'action' || e.id === root) continue
      view.visualization.nodes[e.id] = {
        artifactId: e.id, x: 0, y: (y += 100), width: 150, height: 60, symbolRef: 'action', side: null, offset: null,
      }
    }
    view.visualization.nodes[id('fork1')] = { ...view.visualization.nodes[id('fork1')], width: 300, height: 8 }
    const fork = buildActionFlowGraph(view, 'light', 'TD').nodes.find((n) => n.id === id('fork1'))!
    expect(fork.style).toMatchObject({ width: 300, height: BAR_THICKNESS })
    const join = buildActionFlowGraph(view, 'light', 'TD').nodes.find((n) => n.id === id('rinsed'))!
    // A saved 150 x 60 holds a length of 150, and the thickness is always 8.
    expect(join.style).toMatchObject({ width: 150, height: BAR_THICKNESS })
  })

  it('writes the guards on the branches of a decide and hints yes and no', () => {
    const { edges } = buildActionFlowGraph(wash(), 'light', 'TD')
    const dry = edges.find((e) => e.source === id('clean') && e.target === id('dry'))!
    const again = edges.find((e) => e.source === id('clean') && e.target === id('again'))!
    expect(dry.label).toBe('[spotless]')
    expect(again.label).toBe('[else]')
    // The else branch loops back, so the other branch goes straight on.
    expect(dry.sourceHandle).toBe('out-bottom')
  })

  it('shows no performers on a control node, but on a step', () => {
    const { nodes } = buildActionFlowGraph(wash([], true), 'light', 'TD')
    for (const n of ['fork1', 'again', 'clean']) {
      expect(nodes.find((x) => x.id === id(n))!.data).not.toHaveProperty('performedBy')
    }
    expect(nodes.find((x) => x.id === id('spray'))!.data).toHaveProperty('performedBy')
  })

  it('returns the else branch to the merge in the loop corridor, entering on its right side', () => {
    const { edges } = buildActionFlowGraph(wash(), 'light', 'TD')
    const loop = edges.find((e) => e.source === id('clean') && e.target === id('again'))!
    expect(loop.data).toMatchObject({ feedback: true })
    expect(loop.targetHandle).toBe('in-right')
    expect(loop.sourceHandle).toBe('out-right')
    // The merge has the diamond's handles: its way out and in are not an action's.
    const out = edges.find((e) => e.source === id('again'))!
    expect(out.sourceHandle).toBe('out-bottom')
    expect(out.targetHandle).toBe('top')
  })

  it('Redraw: Connections picks handles every control node has, and the saved sides come back on a reopen', () => {
    const view = wash()
    const first = buildActionFlowGraph(view, 'light', 'TD')
    const order = new Map(first.edges.map((e, i) => [e.id, i]))
    const out = redrawFlowConnections(first.nodes, first.edges, { startId: id('start'), order })
    const shapeOf = new Map(first.nodes.map((n) => [n.id, flowShape(n.data as ActionNodeData)]))
    expect(shapeOf.get(id('fork1'))).toBe('bar')
    expect(shapeOf.get(id('again'))).toBe('merge')
    for (const e of out.edges) {
      expect(flowHandleSide(shapeOf.get(e.source)!, 'source', e.sourceHandle!), `${e.id} source`).not.toBeNull()
      expect(flowHandleSide(shapeOf.get(e.target)!, 'target', e.targetHandle!), `${e.id} target`).not.toBeNull()
    }
    // The else loop into the merge is still a loop in the corridor.
    const loop = out.edges.find((e) => e.source === id('clean') && e.target === id('again'))!
    expect(loop.data).toMatchObject({ feedback: true })
    expect(loop.targetHandle).toBe('in-right')

    // Saved with the view, the same sides are read when it is built again.
    view.hasViewLayout = true
    for (const n of first.nodes) {
      view.visualization.nodes[n.id] = {
        artifactId: n.id, x: n.position.x, y: n.position.y, width: Number(n.style!.width),
        height: Number(n.style!.height), symbolRef: 'action', side: null, offset: null,
      }
    }
    for (const [edgeId, patch] of Object.entries(out.edgePatch)) {
      view.visualization.edges[edgeId] = { artifactId: edgeId, ...patch } as never
    }
    const again = buildActionFlowGraph(view, 'light', 'TD')
    for (const e of out.edges) {
      const reopened = again.edges.find((x) => x.id === e.id)!
      expect([reopened.sourceHandle, reopened.targetHandle], e.id).toEqual([e.sourceHandle, e.targetHandle])
    }
  })

  for (const dir of ['TD', 'LR'] as const) {
    it(`reopens a ${dir} flow in which every edge touches a bar as ${dir}`, () => {
      const view = barOnlyFlow()
      const laid = buildActionFlowGraph(view, 'light', dir)
      view.hasViewLayout = true
      for (const n of laid.nodes) {
        view.visualization.nodes[n.id] = {
          artifactId: n.id, x: n.position.x, y: n.position.y, width: Number(n.style!.width),
          height: Number(n.style!.height), symbolRef: 'action', side: null, offset: null,
        }
      }
      // The canvas starts every view in the other direction.
      const reopened = buildActionFlowGraph(view, 'light', dir === 'TD' ? 'LR' : 'TD')
      expect(reopened.nodes.every((n) => (n.data as ActionNodeData).flowDir === dir)).toBe(true)
      const fork = reopened.nodes.find((n) => n.id === id('fork1'))!
      expect(Number(fork.style!.width) > Number(fork.style!.height)).toBe(dir === 'TD')
    })
  }

  for (const dir of ['TD', 'LR'] as const) {
    it(`Redraw: Connections in ${dir} leaves and enters a bar on its long sides, facing the flow`, () => {
      const first = buildActionFlowGraph(wash(), 'light', 'LR')
      const laid = redrawActionFlow(first.nodes, first.edges, dir)
      const order = new Map(laid.edges.map((e, i) => [e.id, i]))
      const out = redrawFlowConnections(laid.nodes, laid.edges, { startId: id('start'), order })
      const [leave, enter] = dir === 'TD' ? ['bottom', 'top'] : ['right', 'left']
      const shapeOf = new Map(laid.nodes.map((n) => [n.id, flowShape(n.data as ActionNodeData)]))
      const bars = new Set([id('fork1'), id('rinsed')])
      const touching = out.edges.filter((e) => bars.has(e.source) || bars.has(e.target))
      expect(touching).toHaveLength(6)
      for (const e of touching) {
        expect(
          [
            flowHandleSide(shapeOf.get(e.source)!, 'source', e.sourceHandle!),
            flowHandleSide(shapeOf.get(e.target)!, 'target', e.targetHandle!),
          ],
          `${e.source} > ${e.target}`,
        ).toEqual([leave, enter])
      }
    })
  }

  it('an explicit control type wins over a marker name: join stop; is a bar, not done', () => {
    const view = wash()
    view.semantic[id('rinsed')] = { ...view.semantic[id('rinsed')], name: 'stop' }
    view.semantic[id('fork1')] = { ...view.semantic[id('fork1')], name: 'start' }
    const { nodes } = buildActionFlowGraph(view, 'light', 'TD')
    const join = nodes.find((n) => n.id === id('rinsed'))!
    expect(join.data).toMatchObject({ controlKind: 'join', isDone: false })
    expect(nodes.find((n) => n.id === id('fork1'))!.data).toMatchObject({ controlKind: 'fork', isStart: false })
  })

  it('reopens a legacy LR flow whose fork and join were saved as a diamond and a box as LR', () => {
    // Saved between phase 2 and the bars: no bar yet, so the fork is a 120 x 80 diamond and the join a box.
    const view = barOnlyFlow()
    const laid = buildActionFlowGraph(view, 'light', 'LR')
    view.hasViewLayout = true
    for (const n of laid.nodes) {
      const legacy = n.id === id('fork1') ? [120, 80] : n.id === id('rinsed') ? [150, 56] : [Number(n.style!.width), Number(n.style!.height)]
      view.visualization.nodes[n.id] = {
        artifactId: n.id, x: n.position.x, y: n.position.y, width: legacy[0], height: legacy[1],
        symbolRef: 'action', side: null, offset: null,
      }
    }
    const reopened = buildActionFlowGraph(view, 'light', 'LR')
    expect(reopened.nodes.every((n) => (n.data as ActionNodeData).flowDir === 'LR')).toBe(true)
  })
})

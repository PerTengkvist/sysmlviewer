import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { SemanticElement, ViewPayload } from '../../../../api'
import { buildActionFlowGraph } from './buildActionFlowGraph'

const ROOT = 'P::Charge'
const id = (n: string) => `${ROOT}::${n}`

type Step = [name: string, typeRef: string | null]
type Succ = [name: string, from: string, to: string]

function el(
  eid: string,
  kind: 'action' | 'succession',
  name: string,
  extra: Partial<SemanticElement> = {},
): SemanticElement {
  return {
    id: eid, kind, name, parentId: ROOT, typeRef: null, sourceId: null, targetId: null,
    children: [], fileId: 'f', ...extra,
  } as SemanticElement
}

/** A flow view; successions are children of the root in the order given. */
function flow(steps: Step[], succs: Succ[], hasViewLayout: boolean, rootId = ROOT): ViewPayload {
  const semantic: Record<string, SemanticElement> = {
    [rootId]: {
      ...el(rootId, 'action', 'Charge'),
      parentId: 'P',
      children: [...steps.map(([n]) => id(n)), ...succs.map(([n]) => id(n))],
    },
  }
  for (const [n, t] of steps) semantic[id(n)] = el(id(n), 'action', n, { typeRef: t })
  for (const [n, a, b] of succs) {
    semantic[id(n)] = el(id(n), 'succession', n, { sourceId: id(a), targetId: id(b) })
  }
  // The project's default positions: one row at y = 120.
  const nodes: ViewPayload['visualization']['nodes'] = {}
  steps.forEach(([n], i) => {
    nodes[id(n)] = {
      artifactId: id(n), x: 80 + i * 200, y: 120, width: 150, height: 56,
      symbolRef: 'action', side: null, offset: null,
    }
  })
  return {
    view: { id: 'P::V', name: 'V', rootArtifactId: rootId, parentViewId: null, typeRef: 'ActionFlowView' },
    diagramMode: 'actionFlow',
    semantic,
    visualization: { nodes, edges: {} },
    subdiagrams: [],
    menus: {},
    hasViewLayout,
  } as ViewPayload
}

const CHARGE_STEPS: Step[] = [
  ['start', 'start'], ['connectCharger', null], ['negotiateSession', null], ['transferEnergy', null],
  ['reportCharge', null], ['pluggedIn', 'decision'], ['endSession', null], ['done', 'done'],
]
const CHARGE_SUCCS: Succ[] = [
  ['succ1', 'start', 'connectCharger'], ['succ2', 'connectCharger', 'negotiateSession'],
  ['succ3', 'negotiateSession', 'transferEnergy'], ['succ4', 'transferEnergy', 'reportCharge'],
  ['succ5', 'reportCharge', 'pluggedIn'], ['if_pluggedIn_yes', 'pluggedIn', 'transferEnergy'],
  ['if_pluggedIn_else', 'pluggedIn', 'endSession'], ['succ6', 'endSession', 'done'],
]

describe('buildActionFlowGraph without its own layout', () => {
  it('lays the view out as a flow, not on the project default row', () => {
    const { nodes, edges } = buildActionFlowGraph(flow(CHARGE_STEPS, CHARGE_SUCCS, false), 'light', 'LR')
    const x = (n: string) => nodes.find((nd) => nd.id === id(n))!.position.x
    expect(new Set(nodes.map((n) => n.position.y)).size).toBeGreaterThan(1)
    for (const e of edges) {
      if (e.id === id('if_pluggedIn_yes')) continue
      expect(x(e.target.split('::').pop()!)).toBeGreaterThan(x(e.source.split('::').pop()!))
    }
    expect(x('start')).toBe(Math.min(...nodes.map((n) => n.position.x)))
    expect(x('done')).toBe(Math.max(...nodes.map((n) => n.position.x)))

    const loop = edges.find((e) => e.id === id('if_pluggedIn_yes'))!
    expect(loop).toMatchObject({ sourceHandle: 'out-bottom', targetHandle: 'in-bottom' })
    expect((loop.data as { feedback?: boolean }).feedback).toBe(true)
    expect((loop as { pathOptions?: { offset: number } }).pathOptions!.offset).toBeGreaterThan(0)
    expect(edges.find((e) => e.id === id('if_pluggedIn_else'))!.sourceHandle).toBe('out-right')
  })

  it('TD: the loop leaves and enters on the right', () => {
    const { edges } = buildActionFlowGraph(flow(CHARGE_STEPS, CHARGE_SUCCS, false), 'light', 'TD')
    expect(edges.find((e) => e.id === id('if_pluggedIn_yes'))).toMatchObject({
      sourceHandle: 'out-right', targetHandle: 'in-right',
    })
  })

  it('model order decides the loop edge, not the id order', () => {
    const steps: Step[] = [['start', 'start'], ['a', null], ['b', null], ['done', 'done']]
    // Not structured: a and b lead into each other. By id the walk would take
    // start -> b first and mark a -> b (z7); the model order marks b -> a (z6).
    const succs: Succ[] = [
      ['z9', 'start', 'a'], ['z8', 'start', 'b'], ['z7', 'a', 'b'], ['z6', 'b', 'a'], ['z5', 'a', 'done'],
    ]
    const { edges } = buildActionFlowGraph(flow(steps, succs, false), 'light', 'TD')
    const feedback = edges.filter((e) => (e.data as { feedback?: boolean }).feedback).map((e) => e.id)
    expect(feedback).toEqual([id('z6')])
  })
})

describe('buildActionFlowGraph with its own layout', () => {
  it('keeps every position of BootFlowView', () => {
    const file = JSON.parse(
      readFileSync(new URL('../../../../../../examples/diagrams/views/BootFlowView.json', import.meta.url), 'utf8'),
    ) as { nodes: Record<string, { x: number; y: number; width: number; height: number }> }
    const root = 'ActionExample::BootFlow'
    const names = Object.keys(file.nodes).map((k) => k.split('::').pop()!)
    const view = flow(
      names.map((n): Step => [n, n === 'start' ? 'start' : n === 'stop' ? 'done' : null]),
      [],
      true,
      root,
    )
    // Re-key to the real ids.
    const nodes: ViewPayload['visualization']['nodes'] = {}
    for (const [k, v] of Object.entries(file.nodes)) {
      nodes[k] = { artifactId: k, symbolRef: 'action', side: null, offset: null, ...v }
    }
    const semantic: ViewPayload['semantic'] = {}
    for (const n of names) semantic[`${root}::${n}`] = el(`${root}::${n}`, 'action', n, {
      parentId: root, typeRef: n === 'start' ? 'start' : n === 'stop' ? 'done' : n === 'testSuccessful' ? 'decision' : null,
    })
    semantic[root] = { ...view.semantic[root], id: root, children: [] }
    const built = buildActionFlowGraph({ ...view, semantic, visualization: { nodes, edges: {} } }, 'light')
    for (const n of built.nodes) {
      expect(n.position).toEqual({ x: file.nodes[n.id].x, y: file.nodes[n.id].y })
    }
  })

  it('reads the direction of a saved layout without the loop edge', () => {
    const steps: Step[] = [['start', 'start'], ['a', null], ['b', null], ['done', 'done']]
    const succs: Succ[] = [
      ['s1', 'start', 'a'], ['s2', 'a', 'b'], ['s3', 'b', 'a'], ['s4', 'b', 'done'],
    ]
    const view = flow(steps, succs, true)
    const spots: Record<string, [number, number]> = {
      start: [0, 0], a: [0, 300], b: [300, 310], done: [300, 320],
    }
    for (const [n, [x, y]] of Object.entries(spots)) {
      Object.assign(view.visualization.nodes[id(n)], { x, y })
    }
    // With the loop edge counted this would read as LR (dx > dy).
    const { nodes } = buildActionFlowGraph(view, 'light', 'LR')
    expect((nodes[0].data as { flowDir: string }).flowDir).toBe('TD')
  })

  it('keeps the direction and the handles of BootFlowView, successions included', () => {
    const file = JSON.parse(
      readFileSync(new URL('../../../../../../examples/diagrams/views/BootFlowView.json', import.meta.url), 'utf8'),
    ) as { nodes: Record<string, { x: number; y: number; width: number; height: number }> }
    const root = 'ActionExample::BootFlow'
    const steps: Step[] = [
      ['start', 'start'], ['loadApplication', null], ['startupTests', null], ['testSuccessful', 'decision'],
      ['ready', null], ['reportFailure', null], ['stop', 'done'],
    ]
    const succs: Succ[] = [
      ['s1', 'start', 'loadApplication'], ['s2', 'loadApplication', 'startupTests'],
      ['s3', 'startupTests', 'testSuccessful'], ['yes', 'testSuccessful', 'ready'],
      ['no', 'testSuccessful', 'reportFailure'], ['s4', 'ready', 'stop'], ['s5', 'reportFailure', 'stop'],
    ]
    const view = flow(steps, succs, true, root)
    // flow() keys its elements under P::Charge; rebuild them under the real root.
    const semantic: ViewPayload['semantic'] = { [root]: { ...view.semantic[root], id: root, parentId: 'ActionExample' } }
    semantic[root].children = [...steps.map(([n]) => `${root}::${n}`), ...succs.map(([n]) => `${root}::${n}`)]
    for (const [n, t] of steps) {
      semantic[`${root}::${n}`] = el(`${root}::${n}`, 'action', n, { parentId: root, typeRef: t })
    }
    for (const [n, a, b] of succs) {
      semantic[`${root}::${n}`] = el(`${root}::${n}`, 'succession', n, {
        parentId: root, sourceId: `${root}::${a}`, targetId: `${root}::${b}`,
      })
    }
    const nodes: ViewPayload['visualization']['nodes'] = {}
    for (const [k, v] of Object.entries(file.nodes)) {
      nodes[k] = { artifactId: k, symbolRef: 'action', side: null, offset: null, ...v }
    }
    const { nodes: built, edges } = buildActionFlowGraph(
      { ...view, view: { ...view.view, rootArtifactId: root }, semantic, visualization: { nodes, edges: {} } },
      'light',
      'LR',
    )
    expect((built[0].data as { flowDir: string }).flowDir).toBe('TD')
    const handles = Object.fromEntries(
      edges.map((e) => [e.id.split('::').pop(), `${e.sourceHandle}>${e.targetHandle}`]),
    )
    expect(handles).toEqual({
      s1: 'bottom>top', s2: 'bottom>top', s3: 'bottom>in-top', yes: 'out-left>top',
      no: 'out-right>top', s4: 'bottom>top', s5: 'bottom>top',
    })
    for (const e of edges) expect((e as { pathOptions?: unknown }).pathOptions).toBeUndefined()
  })
})

import type { Edge, Node } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import type { ViewPayload } from '../../../../api'
import { buildActionFlowGraph } from './buildActionFlowGraph'
import { redrawActionFlow } from './redrawActionFlow'

const ROOT = 'P::Charge'
const id = (n: string) => `${ROOT}::${n}`

const STEPS: [string, string | null][] = [
  ['start', 'start'], ['connectCharger', null], ['negotiateSession', null], ['transferEnergy', null],
  ['reportCharge', null], ['pluggedIn', 'decision'], ['endSession', null], ['done', 'done'],
]
const SUCCS: [string, string, string][] = [
  ['succ1', 'start', 'connectCharger'], ['succ2', 'connectCharger', 'negotiateSession'],
  ['succ3', 'negotiateSession', 'transferEnergy'], ['succ4', 'transferEnergy', 'reportCharge'],
  ['succ5', 'reportCharge', 'pluggedIn'], ['if_pluggedIn_yes', 'pluggedIn', 'transferEnergy'],
  ['if_pluggedIn_else', 'pluggedIn', 'endSession'], ['succ6', 'endSession', 'done'],
]

function chargeView(): ViewPayload {
  const semantic: ViewPayload['semantic'] = {
    [ROOT]: {
      id: ROOT, kind: 'action', name: 'Charge', parentId: 'P', typeRef: null, sourceId: null, targetId: null,
      fileId: 'f', children: [...STEPS.map(([n]) => id(n)), ...SUCCS.map(([n]) => id(n))],
    } as ViewPayload['semantic'][string],
  }
  const nodes: ViewPayload['visualization']['nodes'] = {}
  STEPS.forEach(([n, t], i) => {
    semantic[id(n)] = {
      id: id(n), kind: 'action', name: n, parentId: ROOT, typeRef: t, sourceId: null, targetId: null,
      children: [], fileId: 'f',
    } as ViewPayload['semantic'][string]
    nodes[id(n)] = {
      artifactId: id(n), x: 80 + i * 200, y: 120, width: 150, height: 56, symbolRef: 'action',
      side: null, offset: null,
    }
  })
  for (const [n, a, b] of SUCCS) {
    semantic[id(n)] = {
      id: id(n), kind: 'succession', name: n, parentId: ROOT, typeRef: null, sourceId: id(a), targetId: id(b),
      children: [], fileId: 'f',
    } as ViewPayload['semantic'][string]
  }
  return {
    view: { id: 'P::V', name: 'V', rootArtifactId: ROOT, parentViewId: null, typeRef: 'ActionFlowView' },
    diagramMode: 'actionFlow', semantic, visualization: { nodes, edges: {} }, subdiagrams: [], menus: {},
    hasViewLayout: true,
  } as ViewPayload
}

function built(): { nodes: Node[]; edges: Edge[] } {
  return buildActionFlowGraph(chargeView(), 'light', 'LR')
}

describe('redrawActionFlow', () => {
  it('TD: the charge loop runs down, the loop returns on the right', () => {
    const { nodes, edges } = built()
    const out = redrawActionFlow(nodes, edges, 'TD')
    const y = (n: string) => out.nodes.find((x) => x.id === id(n))!.position.y
    expect(y('transferEnergy')).toBeLessThan(y('reportCharge'))
    expect(y('reportCharge')).toBeLessThan(y('pluggedIn'))
    expect(y('pluggedIn')).toBeLessThan(y('endSession'))
    expect(y('endSession')).toBeLessThan(y('done'))
    expect(y('start')).toBe(Math.min(...out.nodes.map((n) => n.position.y)))
    const loop = out.edges.find((e) => e.id === id('if_pluggedIn_yes'))!
    expect(loop).toMatchObject({ sourceHandle: 'out-right', targetHandle: 'in-right' })
    expect((loop as { pathOptions?: { offset: number } }).pathOptions!.offset).toBeGreaterThan(0)
    expect(out.edges.find((e) => e.id === id('if_pluggedIn_else'))!.sourceHandle).toBe('out-bottom')
  })

  it('LR: the loop returns below the flow', () => {
    const { nodes, edges } = built()
    const out = redrawActionFlow(nodes, edges, 'LR')
    const x = (n: string) => out.nodes.find((c) => c.id === id(n))!.position.x
    expect(x('transferEnergy')).toBeLessThan(x('reportCharge'))
    expect(x('endSession')).toBeGreaterThan(x('pluggedIn'))
    expect(x('done')).toBe(Math.max(...out.nodes.map((n) => n.position.x)))
    expect(out.edges.find((e) => e.id === id('if_pluggedIn_yes'))).toMatchObject({
      sourceHandle: 'out-bottom', targetHandle: 'in-bottom',
    })
    expect(out.edges.find((e) => e.id === id('if_pluggedIn_else'))!.sourceHandle).toBe('out-right')
  })

  it('redraws a flow that was already redrawn the same way', () => {
    const { nodes, edges } = built()
    const once = redrawActionFlow(nodes, edges, 'TD')
    const twice = redrawActionFlow(once.nodes, once.edges, 'TD')
    expect(twice.nodes.map((n) => n.position)).toEqual(once.nodes.map((n) => n.position))
    expect(twice.edges).toEqual(once.edges)
  })

  it('branches lie in lanes: yes left of else in TD', () => {
    const steps: [string, string | null][] = [['start', 'start'], ['g', 'decision'], ['zed', null], ['alpha', null], ['done', 'done']]
    const view = chargeView()
    // Re-use the builder with a small decision flow: yes goes to zed, else to alpha.
    for (const key of Object.keys(view.semantic)) if (key !== ROOT) delete view.semantic[key]
    view.visualization.nodes = {}
    const add = (n: string, t: string | null) => {
      view.semantic[id(n)] = { id: id(n), kind: 'action', name: n, parentId: ROOT, typeRef: t, sourceId: null, targetId: null, children: [], fileId: 'f' } as ViewPayload['semantic'][string]
    }
    steps.forEach(([n, t]) => add(n, t))
    const succ = (n: string, a: string, b: string) => {
      view.semantic[id(n)] = { id: id(n), kind: 'succession', name: n, parentId: ROOT, typeRef: null, sourceId: id(a), targetId: id(b), children: [], fileId: 'f' } as ViewPayload['semantic'][string]
    }
    succ('s1', 'start', 'g'); succ('if_g_yes', 'g', 'zed'); succ('if_g_else', 'g', 'alpha'); succ('s2', 'zed', 'done'); succ('s3', 'alpha', 'done')
    view.semantic[ROOT].children = ['s1', 'if_g_yes', 'if_g_else', 's2', 's3'].map(id)
    view.hasViewLayout = false
    const g = buildActionFlowGraph(view, 'light', 'TD')
    const out = redrawActionFlow(g.nodes, g.edges, 'TD')
    const x = (n: string) => out.nodes.find((c) => c.id === id(n))!.position.x
    expect(x('zed')).toBeLessThan(x('alpha'))
  })

  it('gives every node flowDir and a full patch', () => {
    const { nodes, edges } = built()
    const out = redrawActionFlow(nodes, edges, 'TD')
    for (const n of out.nodes) expect((n.data as { flowDir: string }).flowDir).toBe('TD')
    expect(Object.keys(out.nodePatch).sort()).toEqual(nodes.map((n) => n.id).sort())
    for (const n of out.nodes) {
      expect(out.nodePatch[n.id]).toMatchObject({
        artifactId: n.id, x: n.position.x, y: n.position.y,
        width: Number(n.style!.width), height: Number(n.style!.height),
      })
    }
  })

  it('clears the saved sides of the successions that have them, and only those', () => {
    const { nodes, edges } = built()
    const saved = {
      [id('succ2')]: { artifactId: id('succ2'), sourceSide: 'right', targetSide: 'left' },
      [id('succ3')]: { artifactId: id('succ3'), style: undefined },
      [id('succ4')]: { artifactId: id('succ4'), sourceSide: 'top' },
    } as ViewPayload['visualization']['edges']
    const out = redrawActionFlow(nodes, edges, 'TD', saved)
    expect(out.edgePatch).toEqual({
      [id('succ2')]: { artifactId: id('succ2'), sourceSide: null, targetSide: null },
      [id('succ4')]: { artifactId: id('succ4'), sourceSide: null, targetSide: null },
    })
  })

  it('clears saved sides also for a succession that is not on the canvas (hidden by a filter)', () => {
    const { nodes, edges } = built()
    const hidden = id('hiddenByFilter')
    const saved = {
      [hidden]: { artifactId: hidden, sourceSide: 'left', targetSide: 'right' },
    } as ViewPayload['visualization']['edges']
    expect(redrawActionFlow(nodes, edges, 'TD', saved).edgePatch).toEqual({
      [hidden]: { artifactId: hidden, sourceSide: null, targetSide: null },
    })
  })

  it('has no edge patch when no sides are saved', () => {
    const { nodes, edges } = built()
    expect(redrawActionFlow(nodes, edges, 'TD').edgePatch).toEqual({})
    expect(redrawActionFlow(nodes, edges, 'LR', {}).edgePatch).toEqual({})
  })

  it('draws the canonical handles again on lines that had other sides', () => {
    const { nodes, edges } = built()
    const custom = edges.map((e) => (e.id === id('succ2') ? { ...e, sourceHandle: 'out-left', targetHandle: 'in-right' } : e))
    const out = redrawActionFlow(nodes, custom, 'TD', {})
    expect(out.edges.find((e) => e.id === id('succ2'))).toMatchObject({ sourceHandle: 'bottom', targetHandle: 'top' })
  })
})

describe('redrawActionFlow with a fork and a join', () => {
  const R = 'P::Par'
  const nid = (n: string) => `${R}::${n}`
  const types: Record<string, string | null> = {
    start: 'start', fork1: 'fork', a: null, b: null, c: null, joined: 'join', done: 'done',
  }
  const links: [string, string][] = [
    ['start', 'fork1'], ['fork1', 'a'], ['fork1', 'b'], ['fork1', 'c'],
    ['a', 'joined'], ['b', 'joined'], ['c', 'joined'], ['joined', 'done'],
  ]
  function parView(): ViewPayload {
    const semantic: ViewPayload['semantic'] = {}
    const kids: string[] = []
    for (const [n, t] of Object.entries(types)) {
      kids.push(nid(n))
      semantic[nid(n)] = {
        id: nid(n), kind: 'action', name: n, parentId: R, typeRef: t, sourceId: null, targetId: null,
        children: [], fileId: 'f',
      } as ViewPayload['semantic'][string]
    }
    links.forEach(([a, b], i) => {
      kids.push(nid(`succ${i}`))
      semantic[nid(`succ${i}`)] = {
        id: nid(`succ${i}`), kind: 'succession', name: `succ${i}`, parentId: R, typeRef: null,
        sourceId: nid(a), targetId: nid(b), children: [], fileId: 'f',
      } as ViewPayload['semantic'][string]
    })
    semantic[R] = {
      id: R, kind: 'action', name: 'Par', parentId: 'P', typeRef: null, sourceId: null, targetId: null,
      children: kids, fileId: 'f',
    } as ViewPayload['semantic'][string]
    return {
      view: { id: 'P::V', name: 'V', rootArtifactId: R, parentViewId: null, typeRef: 'ActionFlowView' },
      diagramMode: 'actionFlow', semantic, visualization: { nodes: {}, edges: {} }, subdiagrams: [], menus: {},
    } as ViewPayload
  }
  const size = (nodes: Node[], n: string) => {
    const node = nodes.find((x) => x.id === nid(n))!
    return { w: Number(node.style!.width), h: Number(node.style!.height), x: node.position.x, y: node.position.y }
  }

  it('TD: the bars lie across the flow and cover the three branches, which share a row', () => {
    const { nodes, edges } = buildActionFlowGraph(parView(), 'light', 'LR')
    const out = redrawActionFlow(nodes, edges, 'TD')
    const fork = size(out.nodes, 'fork1')
    expect(fork.h).toBe(8)
    const mids = ['a', 'b', 'c'].map((n) => size(out.nodes, n).x + size(out.nodes, n).w / 2)
    expect(fork.w).toBeGreaterThanOrEqual(Math.max(...mids) - Math.min(...mids) + 40)
    expect(new Set(['a', 'b', 'c'].map((n) => size(out.nodes, n).y)).size).toBe(1)
    expect(out.nodePatch[nid('fork1')]).toMatchObject({ width: fork.w, height: 8 })
    const join = size(out.nodes, 'joined')
    expect(join.h).toBe(8)
    expect(join.x + join.w / 2).toBeCloseTo(fork.x + fork.w / 2)
  })

  it('LR after TD: the bars stand up and the length does not widen the lanes', () => {
    const first = buildActionFlowGraph(parView(), 'light', 'LR')
    const td = redrawActionFlow(first.nodes, first.edges, 'TD')
    // The canvas holds the stretched, measured sizes of TD.
    const measured = td.nodes.map((n) => ({ ...n, width: Number(n.style!.width), height: Number(n.style!.height) }))
    const lr = redrawActionFlow(measured, td.edges, 'LR')
    const fork = size(lr.nodes, 'fork1')
    expect(fork.w).toBe(8)
    expect(fork.h).toBeGreaterThan(80)
    expect(lr.nodePatch[nid('fork1')]).toMatchObject({ width: 8, height: fork.h })
    const again = redrawActionFlow(first.nodes, first.edges, 'LR')
    expect(size(lr.nodes, 'a').y - size(lr.nodes, 'b').y).toBe(size(again.nodes, 'a').y - size(again.nodes, 'b').y)
  })
})

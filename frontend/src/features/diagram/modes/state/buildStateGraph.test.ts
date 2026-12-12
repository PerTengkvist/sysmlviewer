import { describe, expect, it } from 'vitest'
import type { SemanticElement, ViewPayload } from '../../../../api'
import { buildStateGraph } from './buildStateGraph'

const R = 'P::M'
function el(id: string, kind: string, extra: Partial<SemanticElement> = {}): SemanticElement {
  const name = id.split('::').pop()!
  return {
    id,
    kind,
    name,
    parentId: id.split('::').slice(0, -1).join('::'),
    children: [],
    fileId: null,
    ...extra,
  } as SemanticElement
}
function view(
  elements: SemanticElement[],
  nodes: Record<string, { x: number; y: number; width?: number; height?: number }> = {},
): ViewPayload {
  return {
    view: { rootArtifactId: R },
    semantic: Object.fromEntries(elements.map((e) => [e.id, e])),
    visualization: { nodes, edges: {} },
  } as unknown as ViewPayload
}

const lamp = [
  el(`${R}::entry`, 'state', { typeRef: 'initial' }),
  el(`${R}::Off`, 'state'),
  el(`${R}::On`, 'state'),
  el(`${R}::entry_Off`, 'transition', { sourceId: `${R}::entry`, targetId: `${R}::Off` }),
  el(`${R}::turnOn`, 'transition', {
    sourceId: `${R}::Off`,
    targetId: `${R}::On`,
    trigger: 'SwitchPressed',
    guard: 'powerOk',
    effect: 'beep',
  }),
  el(`${R}::t1`, 'transition', {
    sourceId: `${R}::On`,
    targetId: `${R}::Off`,
    trigger: 'Timeout',
  }),
  el(`${R}::On::glow`, 'action', { metadataKeywords: ['do'] }),
  el(`${R}::On::cool`, 'action', { metadataKeywords: ['exit'] }),
  el(`${R}::On::lightUp`, 'action', { metadataKeywords: ['entry'] }),
  el(`${R}::On::warmUp`, 'action', { metadataKeywords: ['entry'], typeRef: 'warmUp' }),
]

describe('buildStateGraph edges', () => {
  it('labels transitions from trigger, guard and effect, with a label background', () => {
    const { edges } = buildStateGraph(view(lamp), 'light')
    const by = Object.fromEntries(edges.map((e) => [e.id, e]))
    expect(by[`${R}::turnOn`].label).toBe('SwitchPressed [powerOk] / beep')
    expect(by[`${R}::t1`].label).toBe('Timeout')
    expect(by[`${R}::entry_Off`].label).toBe('')
    expect(by[`${R}::turnOn`].labelBgStyle).toEqual({
      fill: 'var(--canvas)',
      fillOpacity: 0.85,
    })
    expect(by[`${R}::turnOn`].labelBgPadding).toEqual([4, 2])
  })
})

describe('buildStateGraph nodes', () => {
  it('draws the initial state as a pseudo node and the state actions only in their state', () => {
    const { nodes } = buildStateGraph(view(lamp), 'light')
    expect(nodes.map((n) => n.id).sort()).toEqual([`${R}::Off`, `${R}::On`, `${R}::entry`])
    const entry = nodes.find((n) => n.id === `${R}::entry`)!
    expect((entry.data as { isInitial?: boolean }).isInitial).toBe(true)
    expect(entry.style).toMatchObject({ width: 28, height: 28 })
  })
  it('collects entry, do and exit rows in that order and grows the node', () => {
    const { nodes } = buildStateGraph(view(lamp), 'light')
    const on = nodes.find((n) => n.id === `${R}::On`)!
    expect((on.data as { actions: unknown }).actions).toEqual([
      { kind: 'entry', label: 'lightUp' },
      { kind: 'entry', label: 'warmUp' },
      { kind: 'do', label: 'glow' },
      { kind: 'exit', label: 'cool' },
    ])
    expect(on.style?.height).toBe(72 + 18 * 4)
    const off = nodes.find((n) => n.id === `${R}::Off`)!
    expect((off.data as { actions: unknown }).actions).toEqual([])
    expect(off.style?.height).toBe(72)
  })
  it('raises a lower saved height but keeps a higher one', () => {
    const low = buildStateGraph(view(lamp, { [`${R}::On`]: { x: 0, y: 0, height: 80 } }), 'light')
    expect(low.nodes.find((n) => n.id === `${R}::On`)!.style?.height).toBe(144)
    const high = buildStateGraph(view(lamp, { [`${R}::On`]: { x: 0, y: 0, height: 300 } }), 'light')
    expect(high.nodes.find((n) => n.id === `${R}::On`)!.style?.height).toBe(300)
  })
  it('leaves a machine without transition fields as before (DoorMachine)', () => {
    const door = [
      el(`${R}::Closed`, 'state'),
      el(`${R}::Open`, 'state'),
      el(`${R}::open`, 'transition', { sourceId: `${R}::Closed`, targetId: `${R}::Open` }),
      el(`${R}::t1`, 'transition', { sourceId: `${R}::Open`, targetId: `${R}::Closed` }),
    ]
    const { nodes, edges } = buildStateGraph(view(door), 'light')
    expect(nodes.map((n) => [n.id, n.style])).toEqual([
      [`${R}::Closed`, { width: 140, height: 72 }],
      [`${R}::Open`, { width: 140, height: 72 }],
    ])
    expect(edges.map((e) => e.label)).toEqual(['open', ''])
  })
})

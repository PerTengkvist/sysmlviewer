import type { Edge, Node } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { LOOP_GAP } from '../../layout/flowLayout'
import { rerouteFlowLoops } from './rerouteFlowLoops'

const node = (id: string, x: number, y: number, flowDir: 'TD' | 'LR' = 'LR'): Node => ({
  id,
  type: 'action',
  position: { x, y },
  style: { width: 150, height: 56 },
  data: { label: id, artifactId: id, viewMode: 'light', flowDir },
})
const loop = (offset: number): Edge =>
  ({
    id: 'c>a', source: 'c', target: 'a', sourceHandle: 'bottom', targetHandle: 'in-bottom',
    pathOptions: { offset }, data: { feedback: true },
  }) as Edge
const offsetOf = (e: Edge) => (e as { pathOptions?: { offset?: number } }).pathOptions!.offset!

describe('rerouteFlowLoops', () => {
  it('draws a loop corridor again from the positions the nodes have now', () => {
    // b was dragged far below the flow, into the corridor an older routing drew.
    const nodes = [node('a', 0, 0), node('b', 200, 300), node('c', 400, 0)]
    const out = rerouteFlowLoops(nodes, [loop(30)])
    expect(56 + offsetOf(out[0])).toBeGreaterThanOrEqual(300 + 56 + LOOP_GAP)
  })

  it('leaves lines that are no loops, and kept lines, as they are', () => {
    const nodes = [node('a', 0, 0), node('b', 200, 300), node('c', 400, 0)]
    const plain = { id: 'a>b', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in', data: {} } as Edge
    const kept = { ...loop(7), data: { feedback: true, savedSides: true } } as Edge
    const out = rerouteFlowLoops(nodes, [plain, kept])
    expect(out).toEqual([plain, kept])
  })

  it('uses the direction the nodes carry', () => {
    const nodes = [node('a', 0, 0, 'TD'), node('b', 0, 300, 'TD'), node('c', 0, 600, 'TD')]
    const td = { ...loop(10), source: 'c', target: 'a', sourceHandle: 'out', targetHandle: 'in-right' } as Edge
    const out = rerouteFlowLoops(nodes, [td])
    expect(out[0]).toMatchObject({ sourceHandle: 'out', targetHandle: 'in-right' })
  })

  it('returns the same edges when nothing loops', () => {
    const edges = [{ id: 'a>b', source: 'a', target: 'b' } as Edge]
    expect(rerouteFlowLoops([node('a', 0, 0), node('b', 200, 0)], edges)).toBe(edges)
  })
})

import type { Node } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import type { VisualizationNode } from '../../../../api'
import { savedBarSpan } from './actionNodeSize'
import { completeFlowLayoutPatch, flowConnectionsNodePatch, restoredNodePatch } from './completeFlowLayout'

const node = (id: string, x: number, y: number): Node => ({
  id,
  position: { x, y },
  style: { width: 150, height: 56 },
  data: {},
})
const NODES = [node('a', 10, 20), node('b', 30, 40), node('c', 50, 60)]

describe('completeFlowLayoutPatch', () => {
  it('a view without its own layout saves every node with the first moved one', () => {
    const patch = { b: { artifactId: 'b', x: 99, y: 98, width: 150, height: 56 } }
    const out = completeFlowLayoutPatch(patch, NODES, false)
    expect(Object.keys(out).sort()).toEqual(['a', 'b', 'c'])
    expect(out.b).toEqual(patch.b)
    expect(out.a).toEqual({ artifactId: 'a', x: 10, y: 20, width: 150, height: 56 })
    expect(out.c).toMatchObject({ x: 50, y: 60 })
  })

  it('leaves the patch as it is once the view has a layout', () => {
    const patch = { b: { artifactId: 'b', x: 99, y: 98 } }
    expect(completeFlowLayoutPatch(patch, NODES, true)).toBe(patch)
  })

  it('leaves a patch that saves no position as it is', () => {
    const patch = { b: { artifactId: 'b', labelOffset: null } }
    expect(completeFlowLayoutPatch(patch, NODES, false)).toBe(patch)
  })
})

describe('restoredNodePatch', () => {
  // The snapshot of a view without a layout of its own holds the project defaults.
  const snap = {
    a: { artifactId: 'a', x: 80, y: 120, width: 150, height: 56, editLocked: false },
    b: { artifactId: 'b', x: 280, y: 120, width: 150, height: 56, editLocked: false },
  } as unknown as Record<string, VisualizationNode>

  it('restores everything, and clears what undo must clear, in a view with a layout', () => {
    const patch = restoredNodePatch(snap, false)
    expect(patch.a).toEqual({ labelOffset: null, anchors: null, ...snap.a })
  })

  it('in a view without a layout restores the lock and style but no position', () => {
    const patch = restoredNodePatch(snap, true)
    expect(patch.a).toEqual({ artifactId: 'a', labelOffset: null, anchors: null, editLocked: false })
    // So the first-save rule does not turn the default row into the layout.
    const out = completeFlowLayoutPatch(patch, NODES, false)
    expect(out).toBe(patch)
    for (const n of Object.values(out)) {
      expect(n).not.toHaveProperty('x')
      expect(n).not.toHaveProperty('y')
    }
  })
})

describe('flowConnectionsNodePatch', () => {
  it('saves the positions with the sides when the view has no layout of its own', () => {
    const out = flowConnectionsNodePatch(NODES, false)
    expect(Object.keys(out).sort()).toEqual(['a', 'b', 'c'])
    expect(out.b).toMatchObject({ artifactId: 'b', x: 30, y: 40 })
  })

  it('saves no position when the view has a layout', () => {
    expect(flowConnectionsNodePatch(NODES, true)).toEqual({})
  })
})

describe('stretched bars in a saved layout', () => {
  it('the first position save keeps the stretched size of a bar, and the length is read back', () => {
    const bar: Node = { id: 'fork1', position: { x: 10, y: 20 }, style: { width: 460, height: 8 }, data: { controlKind: 'fork' } }
    const other = node('b', 30, 40)
    const patch = { b: { artifactId: 'b', x: 99, y: 98 } }
    const out = completeFlowLayoutPatch(patch, [bar, other], false)
    expect(out.fork1).toMatchObject({ x: 10, y: 20, width: 460, height: 8 })
    expect(savedBarSpan(out.fork1 as { width?: number; height?: number })).toBe(460)
  })
})

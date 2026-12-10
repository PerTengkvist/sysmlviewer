import type { Node } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { completeFlowLayoutPatch } from './completeFlowLayout'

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

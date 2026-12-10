import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ReactFlowProvider, type NodeProps } from '@xyflow/react'
import type { PortSide } from '../../../../api'
import { ActionNode, type ActionNodeData } from './ActionNode'
import { flowHandleId, flowHandleSide, flowShape, type FlowShape } from './flowHandles'

const SIDES: PortSide[] = ['top', 'right', 'bottom', 'left']
const SHAPES: FlowShape[] = ['action', 'decision', 'start', 'done', 'bar', 'merge']
const DATA: Record<FlowShape, Partial<ActionNodeData>> = {
  action: {},
  decision: { isDecision: true },
  start: { isStart: true },
  done: { isDone: true },
  bar: { controlKind: 'fork' },
  merge: { controlKind: 'merge' },
}

function rendered(shape: FlowShape): Map<string, string> {
  const props = {
    id: 'n1',
    data: { label: 'n1', artifactId: 'n1', viewMode: 'light', ...DATA[shape] },
    selected: false,
  } as unknown as NodeProps
  const html = renderToStaticMarkup(
    createElement(ReactFlowProvider, null, createElement(ActionNode, props)),
  )
  const out = new Map<string, string>()
  for (const m of html.matchAll(/<div[^>]*data-handleid="([^"]+)"[^>]*>/g)) {
    const type = m[0].includes(' source') ? 'source' : 'target'
    const side = /react-flow__handle-(left|right|top|bottom)/.exec(m[0])?.[1]
    out.set(m[1] + ':' + type, side ?? '?')
  }
  return out
}

describe('flowShape', () => {
  it('reads the shape from the node data', () => {
    for (const shape of SHAPES) expect(flowShape(DATA[shape] as ActionNodeData)).toBe(shape)
  })
})

describe('flowHandleId', () => {
  it('names a handle the node renders, on the same side and of the same type', () => {
    for (const shape of SHAPES) {
      const dom = rendered(shape)
      for (const end of ['source', 'target'] as const) {
        for (const side of SIDES) {
          const id = flowHandleId(shape, end, side)
          if (id === null) continue
          expect(dom.get(`${id}:${end}`), `${shape} ${end} ${side} -> ${id}`).toBe(side)
        }
      }
    }
  })

  it('reads back the side it was given', () => {
    for (const shape of SHAPES) {
      for (const end of ['source', 'target'] as const) {
        for (const side of SIDES) {
          const id = flowHandleId(shape, end, side)
          if (id !== null) expect(flowHandleSide(shape, end, id)).toBe(side)
        }
      }
    }
    expect(flowHandleSide('action', 'source', 'nope')).toBeNull()
    expect(flowHandleSide('action', 'target', 'out')).toBeNull()
  })

  it('has every side for every end a shape has, none for the end it lacks', () => {
    for (const shape of SHAPES) {
      for (const side of SIDES) {
        expect(flowHandleId(shape, 'source', side) === null).toBe(shape === 'done')
        expect(flowHandleId(shape, 'target', side) === null).toBe(shape === 'start')
      }
    }
  })

  it('keeps the table of the plan', () => {
    expect(SIDES.map((s) => flowHandleId('action', 'source', s))).toEqual(['out-top', 'out', 'bottom', 'out-left'])
    expect(SIDES.map((s) => flowHandleId('action', 'target', s))).toEqual(['top', 'in-right', 'in-bottom', 'in'])
    expect(SIDES.map((s) => flowHandleId('decision', 'source', s))).toEqual(['out-top', 'out-right', 'out-bottom', 'out-left'])
    expect(SIDES.map((s) => flowHandleId('decision', 'target', s))).toEqual(['in-top', 'in-right', 'in-bottom', 'in-left'])
    expect(SIDES.map((s) => flowHandleId('start', 'source', s))).toEqual(['out-top', 'out', 'bottom', 'out-left'])
    expect(SIDES.map((s) => flowHandleId('done', 'target', s))).toEqual(['top', 'in-right', 'in-bottom', 'in'])
  })
})

describe('the handles in the DOM order', () => {
  it('keeps today\'s handles first, the new ones last', () => {
    const order = (shape: FlowShape) => [...rendered(shape).keys()]
    expect(order('action')).toEqual([
      'out:source', 'in:target', 'bottom:source', 'top:target', 'in-right:target', 'in-bottom:target',
      'out-top:source', 'out-left:source',
    ])
    expect(order('start')).toEqual(['out:source', 'bottom:source', 'out-top:source', 'out-left:source'])
    expect(order('decision').slice(0, 8)).toEqual([
      'in-top:target', 'in-left:target', 'out-bottom:source', 'out-left:source',
      'out-right:source', 'out-top:source', 'in-right:target', 'in-bottom:target',
    ])
    expect(order('decision')).toHaveLength(8)
    expect(order('done')).toHaveLength(6)
  })
})

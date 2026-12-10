import type { PortSide } from '../../../../api'
import type { ActionNodeData } from './ActionNode'

export type FlowShape = 'start' | 'done' | 'decision' | 'action' | 'bar' | 'merge'
type End = 'source' | 'target'

/** Handle ids by side, in the order top, right, bottom, left; null: the shape has none there. */
export const FLOW_SIDES: PortSide[] = ['top', 'right', 'bottom', 'left']
const ACTION_HANDLES = {
  source: ['out-top', 'out', 'bottom', 'out-left'],
  target: ['top', 'in-right', 'in-bottom', 'in'],
}
const DIAMOND_HANDLES = {
  source: ['out-top', 'out-right', 'out-bottom', 'out-left'],
  target: ['in-top', 'in-right', 'in-bottom', 'in-left'],
}
const TABLE: Record<FlowShape, Record<End, (string | null)[]>> = {
  action: ACTION_HANDLES,
  // A fork or join bar has the handles of an action; a merge those of a decision.
  bar: ACTION_HANDLES,
  decision: DIAMOND_HANDLES,
  merge: DIAMOND_HANDLES,
  start: {
    source: ['out-top', 'out', 'bottom', 'out-left'],
    target: [null, null, null, null],
  },
  done: {
    source: [null, null, null, null],
    target: ['top', 'in-right', 'in-bottom', 'in'],
  },
}

/** The side a loop leaves and enters on: TD right, LR bottom (as routeFlowLoops draws it). */
export const loopSide = (dir: 'TD' | 'LR'): PortSide => (dir === 'TD' ? 'right' : 'bottom')

export function flowShape(data: ActionNodeData): FlowShape {
  if (data.isStart) return 'start'
  if (data.isDone) return 'done'
  if (data.controlKind === 'fork' || data.controlKind === 'join') return 'bar'
  if (data.controlKind === 'merge') return 'merge'
  return data.isDecision ? 'decision' : 'action'
}

/** The handle a shape has on `side` for the source or target end of a flow line. */
export function flowHandleId(shape: FlowShape, end: End, side: PortSide): string | null {
  return TABLE[shape][end][FLOW_SIDES.indexOf(side)] ?? null
}

/** The side of a handle id, or null for an id the shape does not have at that end. */
export function flowHandleSide(shape: FlowShape, end: End, handleId: string): PortSide | null {
  const i = TABLE[shape][end].indexOf(handleId)
  return i < 0 ? null : FLOW_SIDES[i]
}

import type { Edge, Node } from '@xyflow/react'
import { routeFlowLoops } from '../../layout/flowLayout'
import type { ActionNodeData } from './ActionNode'

/**
 * Loop corridors of an action flow drawn again from the positions the nodes
 * have on screen. A rebuild computes them from the positions the view last
 * saw, which are older when a node was dragged since. Loops are the edges the
 * build marked `data.feedback`; edges with saved sides (`data.savedSides`) stay.
 */
export function rerouteFlowLoops(nodes: Node[], edges: Edge[]): Edge[] {
  const flag = (e: Edge, key: string) => (e.data as Record<string, unknown> | undefined)?.[key] === true
  const feedback = new Set(edges.filter((e) => flag(e, 'feedback')).map((e) => e.id))
  if (!feedback.size) return edges
  const keep = new Set(edges.filter((e) => flag(e, 'savedSides')).map((e) => e.id))
  const dir = (nodes[0]?.data as ActionNodeData | undefined)?.flowDir ?? 'LR'
  return routeFlowLoops(nodes, edges, feedback, dir, keep)
}

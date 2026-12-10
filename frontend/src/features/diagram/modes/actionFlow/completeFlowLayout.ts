import type { Node } from '@xyflow/react'
import { buildDragStopPatch, type NodePatch } from '../../persistGeometry'

/**
 * A view without a layout of its own shows the flow layout, which is never
 * saved. Saving the position of one node would make that node the view's only
 * saved one, and every other node would fall back to the project defaults on
 * the next open. So the first position save of such a view holds every node.
 */
export function completeFlowLayoutPatch(
  patch: NodePatch,
  nodes: Node[],
  hasViewLayout: boolean,
): NodePatch {
  if (hasViewLayout) return patch
  if (!Object.values(patch).some((p) => p.x !== undefined || p.y !== undefined)) return patch
  return { ...buildDragStopPatch(nodes.filter((n) => !patch[n.id])), ...patch }
}

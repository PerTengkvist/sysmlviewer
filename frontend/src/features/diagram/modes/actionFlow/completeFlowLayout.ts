import type { Node } from '@xyflow/react'
import type { VisualizationNode } from '../../../../api'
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

/**
 * The node patch an undo or redo sends for a snapshot. A name at its default
 * place has no saved offset, so undo clears it; the same for boundary anchors.
 * A flow without a layout of its own shows the flow layout, and a snapshot of it
 * holds the project's default positions: those must not become its layout, so
 * only the position and size are left out and the lock and style come back.
 */
export function restoredNodePatch(
  snapNodes: Record<string, VisualizationNode>,
  unsavedFlow: boolean,
): NodePatch {
  const patch: NodePatch = {}
  for (const [id, node] of Object.entries(snapNodes)) {
    const { x: _x, y: _y, width: _w, height: _h, ...rest } = node
    patch[id] = { labelOffset: null, anchors: null, ...(unsavedFlow ? rest : node) }
  }
  return patch
}

/**
 * Redraw: Connections moves nothing, but sides belong to the layout they were
 * drawn on. In a view without a layout of its own that layout is the flow layout
 * on screen, which is never saved, so it is saved with the sides.
 */
export function flowConnectionsNodePatch(nodes: Node[], hasViewLayout: boolean): NodePatch {
  return hasViewLayout ? {} : buildDragStopPatch(nodes)
}

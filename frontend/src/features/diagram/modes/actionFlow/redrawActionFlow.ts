import type { Edge, Node } from '@xyflow/react'
import type { VisualizationNode } from '../../../../api'
import type { RedrawDirection } from '../../layout/dependencyLayout'
import { orientEdgeHandles } from '../../layout/dependencyLayout'
import { feedbackEdgeIds, layoutFlow, routeFlowLoops } from '../../layout/flowLayout'
import { nodeExtentSize } from '../../resizeSync'
import { ACTION_FLOW_LAYOUT } from './buildActionFlowGraph'

/**
 * Redraw: TD / LR of an action flow: places the steps as a flow (loops
 * left out of the layering, start first, done last, branches in lanes) and
 * orients the handles, with loops returning in a corridor beside the flow.
 * The edges are in model order.
 */
export function redrawActionFlow(
  nodes: Node[],
  edges: Edge[],
  dir: RedrawDirection,
): { nodes: Node[]; edges: Edge[]; nodePatch: Record<string, Partial<VisualizationNode>> } {
  const hasIn = new Set(edges.map((e) => e.target))
  const startId = (
    nodes.find((n) => (n.data as { isStart?: boolean }).isStart) ??
    nodes.find((n) => !hasIn.has(n.id))
  )?.id
  // What an earlier routing left on the edges is recomputed.
  const plain = edges.map((e) => {
    const { pathOptions: _unused, ...rest } = e as Edge & { pathOptions?: unknown }
    const { feedback: _fb, ...data } = (e.data || {}) as Record<string, unknown>
    return { ...rest, data }
  }) as Edge[]
  const order = new Map(edges.map((e, i) => [e.id, i]))
  const positions = layoutFlow(nodes, plain, startId, {
    dir,
    origin:
      dir === 'TD'
        ? { x: ACTION_FLOW_LAYOUT.cross, y: ACTION_FLOW_LAYOUT.along }
        : { x: ACTION_FLOW_LAYOUT.along, y: ACTION_FLOW_LAYOUT.cross },
    layerGap: ACTION_FLOW_LAYOUT.layerGap,
    laneGap: ACTION_FLOW_LAYOUT.laneGap,
    order,
  })
  const placed = nodes.map((n) => ({
    ...n,
    position: positions[n.id] ?? n.position,
    data: { ...(n.data as object), flowDir: dir },
  }))
  const feedback = feedbackEdgeIds(plain, startId, order)
  const routed = routeFlowLoops(placed, orientEdgeHandles(plain, dir, placed), feedback, dir)

  const nodePatch: Record<string, Partial<VisualizationNode>> = {}
  for (const n of placed) {
    const { width, height } = nodeExtentSize(n)
    nodePatch[n.id] = { artifactId: n.id, x: n.position.x, y: n.position.y, width, height }
  }
  return { nodes: placed, edges: routed, nodePatch }
}

import type { Edge, Node } from '@xyflow/react'
import type { VisualizationEdge, VisualizationNode } from '../../../../api'
import type { RedrawDirection } from '../../layout/dependencyLayout'
import { orientEdgeHandles } from '../../layout/dependencyLayout'
import { feedbackEdgeIds, layoutFlow, routeFlowLoops } from '../../layout/flowLayout'
import { nodeExtentSize } from '../../resizeSync'
import { actionFlowLayoutParams } from './buildActionFlowGraph'

/** The start step of a flow on the canvas: the start node, else one nothing runs into. */
export function flowStartId(nodes: Node[], edges: Edge[]): string | undefined {
  const hasIn = new Set(edges.map((e) => e.target))
  return (
    nodes.find((n) => (n.data as { isStart?: boolean }).isStart) ?? nodes.find((n) => !hasIn.has(n.id))
  )?.id
}

/**
 * Redraw: TD / LR of an action flow: places the steps as a flow (loops
 * left out of the layering, start first, done last, branches in lanes) and
 * orients the handles, with loops returning in a corridor beside the flow.
 * The edges are in model order. The sides saved by Redraw: Connections are
 * cleared (`edgePatch`).
 */
export function redrawActionFlow(
  nodes: Node[],
  edges: Edge[],
  dir: RedrawDirection,
  saved: Record<string, VisualizationEdge> = {},
): {
  nodes: Node[]
  edges: Edge[]
  nodePatch: Record<string, Partial<VisualizationNode>>
  edgePatch: Record<string, Partial<VisualizationEdge>>
} {
  const startId = flowStartId(nodes, edges)
  // What an earlier routing left on the edges is recomputed.
  const plain = edges.map((e) => {
    const { pathOptions: _unused, ...rest } = e as Edge & { pathOptions?: unknown }
    const { feedback: _fb, ...data } = (e.data || {}) as Record<string, unknown>
    return { ...rest, data }
  }) as Edge[]
  const order = new Map(edges.map((e, i) => [e.id, i]))
  const positions = layoutFlow(nodes, plain, startId, actionFlowLayoutParams(dir, order))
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
  // The sides saved for the old layout would point the wrong way: forget them.
  const edgePatch: Record<string, Partial<VisualizationEdge>> = {}
  for (const e of edges) {
    const s = saved[e.id]
    if (s?.sourceSide || s?.targetSide) {
      edgePatch[e.id] = { artifactId: e.id, sourceSide: null, targetSide: null }
    }
  }
  return { nodes: placed, edges: routed, nodePatch, edgePatch }
}

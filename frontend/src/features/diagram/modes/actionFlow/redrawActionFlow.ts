import type { Edge, Node } from '@xyflow/react'
import type { VisualizationEdge, VisualizationNode } from '../../../../api'
import type { RedrawDirection } from '../../layout/dependencyLayout'
import { orientEdgeHandles } from '../../layout/dependencyLayout'
import { feedbackEdgeIds, layoutFlow, routeFlowLoops, stretchBars } from '../../layout/flowLayout'
import { nodeExtentSize } from '../../resizeSync'
import { fixedActionNodeSize } from './actionNodeSize'
import { actionFlowLayoutParams } from './buildActionFlowGraph'
import { withoutLoopRouting } from './redrawFlowConnections'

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
/** A bar across `dir` at its shortest: it is stretched over its branches after the layout. */
function shortBars(nodes: Node[], dir: RedrawDirection): Node[] {
  return nodes.map((n) => {
    const kind = (n.data as { controlKind?: string }).controlKind
    if (kind !== 'fork' && kind !== 'join') return n
    const size = fixedActionNodeSize({ isBar: true, flowDir: dir })!
    // The measured size (`width`, `height`) outranks the style: leave neither behind.
    const { width: _w, height: _h, measured: _m, ...rest } = n
    return { ...rest, style: { ...n.style, ...size } } as Node
  })
}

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
  const plain = withoutLoopRouting(edges)
  const order = new Map(edges.map((e, i) => [e.id, i]))
  const sized = shortBars(nodes, dir)
  const positions = layoutFlow(sized, plain, startId, actionFlowLayoutParams(dir, order))
  const bars = stretchBars(sized, plain, positions, dir)
  const placed = sized.map((n) => ({
    ...n,
    position: bars[n.id] ? { x: bars[n.id].x, y: bars[n.id].y } : (positions[n.id] ?? n.position),
    ...(bars[n.id] ? { style: { ...n.style, width: bars[n.id].width, height: bars[n.id].height } } : {}),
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
  for (const [edgeId, s] of Object.entries(saved)) {
    if (s.sourceSide || s.targetSide) {
      edgePatch[edgeId] = { artifactId: edgeId, sourceSide: null, targetSide: null }
    }
  }
  return { nodes: placed, edges: routed, nodePatch, edgePatch }
}

import type { Edge, Node } from '@xyflow/react'
import type { PortSide, VisualizationEdge } from '../../../../api'
import { isDecisionNode, nodeSize } from '../../layout/dependencyLayout'
import { feedbackEdgeIds, routeFlowLoops, savedFlowDir, type FlowDirection } from '../../layout/flowLayout'
import type { ActionNodeData } from './ActionNode'
import { FLOW_SIDES, flowHandleId, flowShape, loopSide } from './flowHandles'

const VECTOR: Record<PortSide, [number, number]> = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] }
const OPPOSITE: Record<PortSide, PortSide> = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' }

/**
 * The sides of a line from one centre towards another, best first. The
 * dominant axis wins; where neither does, the flow direction does.
 */
function rankSides(dx: number, dy: number, dir: FlowDirection): { side: PortSide; score: number }[] {
  const along: PortSide = dir === 'TD' ? 'bottom' : 'right'
  const len = Math.hypot(dx, dy)
  if (!len) return [{ side: along, score: 1 }, ...FLOW_SIDES.filter((s) => s !== along).map((side) => ({ side, score: 0 }))]
  const desired: PortSide =
    Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 'bottom' : 'top') : along
  const score = (s: PortSide) => (VECTOR[s][0] * dx + VECTOR[s][1] * dy) / len
  // The desired side first; `score` is how well each side lines up with the vector.
  return FLOW_SIDES.map((side) => ({ side, score: score(side) })).sort(
    (a, b) => Number(b.side === desired) - Number(a.side === desired) || b.score - a.score,
  )
}

/** Sides the handles of an edge can be plain handle ids of (both ends), else null. */
function handlesFor(
  edge: Edge,
  nodes: Map<string, Node>,
  source: PortSide,
  target: PortSide,
): { sourceHandle: string; targetHandle: string } | null {
  const s = nodes.get(edge.source)
  const t = nodes.get(edge.target)
  if (!s || !t) return null
  const sourceHandle = flowHandleId(flowShape(s.data as ActionNodeData), 'source', source)
  const targetHandle = flowHandleId(flowShape(t.data as ActionNodeData), 'target', target)
  return sourceHandle && targetHandle ? { sourceHandle, targetHandle } : null
}

/** The edges without what an earlier loop routing left on them (corridor and loop mark). */
export function withoutLoopRouting(edges: Edge[]): Edge[] {
  return edges.map((e) => {
    const { pathOptions: _unused, ...rest } = e as Edge & { pathOptions?: unknown }
    const { feedback: _fb, ...data } = (e.data || {}) as Record<string, unknown>
    return { ...rest, data }
  }) as Edge[]
}

/**
 * Redraw: Connections of an action flow: where each succession leaves and
 * enters its steps, from where the steps stand now. Nothing moves. A line
 * leaves on the side facing its target and enters on the opposite side; the
 * branches of a decision never share a side; a loop goes round beside the
 * flow. `edgePatch` has the sides to save for every succession.
 */
export function redrawFlowConnections(
  nodes: Node[],
  edges: Edge[],
  opts: { startId: string | undefined; order: Map<string, number> },
): { edges: Edge[]; edgePatch: Record<string, Partial<VisualizationEdge>> } {
  const plain = withoutLoopRouting(edges)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const centre = (id: string) => {
    const n = byId.get(id)
    if (!n) return undefined
    const { width, height } = nodeSize(n)
    return { x: n.position.x + width / 2, y: n.position.y + height / 2 }
  }
  // A bar is as long as its branches are far apart, so its centre says nothing of where its lines go:
  // an end on a bar is the point of it nearest the other end.
  const isBar = (id: string) => {
    const kind = (byId.get(id)?.data as ActionNodeData | undefined)?.controlKind
    return kind === 'fork' || kind === 'join'
  }
  const anchor = (id: string, towards: { x: number; y: number } | undefined) => {
    const c = centre(id)
    if (!c || !towards || !isBar(id)) return c
    const { width, height } = nodeSize(byId.get(id)!)
    return width >= height
      ? { x: Math.min(Math.max(towards.x, c.x - width / 2), c.x + width / 2), y: c.y }
      : { x: c.x, y: Math.min(Math.max(towards.y, c.y - height / 2), c.y + height / 2) }
  }
  const feedback = feedbackEdgeIds(plain, opts.startId, opts.order)
  const dir: FlowDirection =
    savedFlowDir(centre, plain, feedback, (id) => {
      const n = byId.get(id)
      const kind = (n?.data as ActionNodeData | undefined)?.controlKind
      if (!n || (kind !== 'fork' && kind !== 'join')) return undefined
      const { width, height } = nodeSize(n)
      return width > height ? 'TD' : height > width ? 'LR' : null
    }) ??
    ((nodes.find((n) => (n.data as ActionNodeData).flowDir)?.data as ActionNodeData | undefined)?.flowDir ?? 'LR')

  // Sides of every line that has handles at both ends.
  const sides = new Map<string, { source: PortSide; target: PortSide }>()
  const loop = loopSide(dir)
  for (const e of plain) if (feedback.has(e.id)) sides.set(e.id, { source: loop, target: loop })

  const forward = plain.filter((e) => !feedback.has(e.id))
  const bySource = new Map<string, Edge[]>()
  for (const e of forward) bySource.set(e.source, [...(bySource.get(e.source) || []), e])
  for (const [sourceId, outs] of bySource) {
    const ranked = outs
      .map((e) => {
        const ends = [centre(sourceId), centre(e.target)]
        const a = anchor(sourceId, ends[1])
        const b = anchor(e.target, ends[0])
        return { e, ranks: a && b ? rankSides(b.x - a.x, b.y - a.y, dir) : null }
      })
      .filter((r): r is { e: Edge; ranks: ReturnType<typeof rankSides> } => r.ranks !== null)
    if (isDecisionNode(byId.get(sourceId))) {
      // No two branches on one side (a loop out of the decision has its side).
      const used = new Set<PortSide>()
      if (plain.some((e) => feedback.has(e.id) && e.source === sourceId)) used.add(loop)
      ranked.sort((x, y) => y.ranks[0].score - x.ranks[0].score)
      for (const r of ranked) {
        const pick = r.ranks.find((c) => !used.has(c.side))?.side ?? r.ranks[0].side
        used.add(pick)
        sides.set(r.e.id, { source: pick, target: OPPOSITE[pick] })
      }
    } else {
      for (const r of ranked) sides.set(r.e.id, { source: r.ranks[0].side, target: OPPOSITE[r.ranks[0].side] })
    }
  }

  const edgePatch: Record<string, Partial<VisualizationEdge>> = {}
  const kept = new Set<string>()
  const oriented = plain.map((e, i) => {
    const s = sides.get(e.id)
    const handles = s && handlesFor(e, byId, s.source, s.target)
    if (!s || !handles) {
      kept.add(e.id)
      return edges[i]
    }
    edgePatch[e.id] = { artifactId: e.id, sourceSide: s.source, targetSide: s.target }
    if (!feedback.has(e.id)) kept.add(e.id)
    return { ...e, ...handles, data: { ...((e.data || {}) as Record<string, unknown>), flowDir: dir } } as Edge
  })
  // Loops get their corridor; everything else keeps the sides chosen here.
  return { edges: routeFlowLoops(nodes, oriented, feedback, dir, kept), edgePatch }
}

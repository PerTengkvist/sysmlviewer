import type { Edge, Node } from '@xyflow/react'
import { branchKind, dependencyLayers, hasDiamondHandles, isDecisionNode, nodeSize } from './dependencyLayout'

/**
 * Top-down layout of an activity flow: the dependency layers of Redraw TD
 * (start on top, done last), with loops left out of the layering, and the
 * branches of a decision in lanes side by side (yes left, else right, as
 * orientEdgeHandles draws them).
 */

/**
 * Edge ids that loop back: depth-first from start, an edge whose target is
 * still on the walk's stack. Converging branches are not loops, so the
 * order of the steps (a preorder walk) is not used for this.
 *
 * The walk follows the edges in `order` (edge id to position in the model;
 * ties by id), else in the array's order. Steps start does not reach are
 * walked afterwards: first those nothing runs into, then the rest, each in
 * the order of its first edge.
 */
export function feedbackEdgeIds(
  edges: Edge[],
  startId: string | undefined,
  order?: Map<string, number>,
): Set<string> {
  const sorted = order
    ? [...edges].sort(
        (a, b) =>
          (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) || a.id.localeCompare(b.id),
      )
    : edges
  const out = new Map<string, Edge[]>()
  const hasIn = new Set<string>()
  for (const e of sorted) {
    const list = out.get(e.source)
    if (list) list.push(e)
    else out.set(e.source, [e])
    hasIn.add(e.target)
  }
  const feedback = new Set<string>()
  const done = new Set<string>()
  const onStack = new Set<string>()
  const visit = (id: string) => {
    onStack.add(id)
    for (const e of out.get(id) || []) {
      if (onStack.has(e.target)) feedback.add(e.id)
      else if (!done.has(e.target)) visit(e.target)
    }
    onStack.delete(id)
    done.add(id)
  }
  if (startId) visit(startId)
  const sources = [...out.keys()]
  for (const id of sources) if (!done.has(id) && !hasIn.has(id)) visit(id)
  for (const id of sources) if (!done.has(id)) visit(id)
  return feedback
}

/** yes first, else last, anything else between. */
function branchRank(e: Edge): number {
  const kind = branchKind(e)
  return kind === 'yes' ? 0 : kind === 'no' ? 2 : 1
}

/**
 * Lane offset of each edge from its source: 0 when the source goes on in one
 * direction only (loops not counted), else its branches spread around it.
 */
function laneOffsets(edges: Edge[]): Map<string, number> {
  const bySource = new Map<string, Edge[]>()
  for (const e of edges) {
    const list = bySource.get(e.source)
    if (list) list.push(e)
    else bySource.set(e.source, [e])
  }
  const offsets = new Map<string, number>()
  for (const list of bySource.values()) {
    const sorted = [...list].sort((a, b) => branchRank(a) - branchRank(b))
    const n = sorted.length
    sorted.forEach((e, i) => {
      // Two branches go one lane left and right; more fan out lane by lane.
      offsets.set(e.id, n === 1 ? 0 : n === 2 ? (i === 0 ? -1 : 1) : i - (n - 1) / 2)
    })
  }
  return offsets
}

export type FlowLayoutOptions = {
  /** x of the middle lane's centre line. */
  centerX: number
  /** y of the first row. */
  top: number
  /** Free space between two rows. */
  rowGap: number
  /** Free space between two lanes. */
  laneGap: number
}

export type FlowDirection = 'TD' | 'LR'

export type FlowLayoutParams = {
  dir: FlowDirection
  /**
   * TD: x of the middle lane's centre line and y of the first row's top.
   * LR: y of the middle lane's centre line and x of the first column's left.
   */
  origin: { x: number; y: number }
  /** Free space between two layers (rows in TD, columns in LR). */
  layerGap: number
  /** Free space between two lanes. */
  laneGap: number
  /** Position of each edge id in the model, for the choice of loop edges. */
  order?: Map<string, number>
}

/** A fork or join, drawn as a bar. */
function isBarNode(n: Node): boolean {
  const kind = (n.data as { controlKind?: string } | undefined)?.controlKind
  return kind === 'fork' || kind === 'join'
}

/**
 * Positions (top-left) of the flow's nodes; each node is centred on its
 * lane and its layer. Layers are the dependency layers without the loop
 * edges, so everything that runs into done is before it. TD and LR are the
 * same layers and lanes, transposed.
 */
export function layoutFlow(
  nodes: Node[],
  edges: Edge[],
  startId: string | undefined,
  opts: FlowLayoutParams,
): Record<string, { x: number; y: number }> {
  const ids = nodes.map((n) => n.id)
  const idSet = new Set(ids)
  const inFlow = edges.filter((e) => e.source !== e.target && idSet.has(e.source) && idSet.has(e.target))
  const feedback = feedbackEdgeIds(inFlow, startId, opts.order)
  const forward = inFlow.filter((e) => !feedback.has(e.id))
  const layers = dependencyLayers(ids, forward)
  // Start leads its layer (other sources are steps nothing runs into).
  if (startId && layers[0]?.includes(startId)) {
    layers[0] = [startId, ...layers[0].filter((id) => id !== startId)]
  }
  // Done is a layer of its own, last.
  const doneIds = new Set(
    nodes.filter((n) => (n.data as { isDone?: boolean } | undefined)?.isDone).map((n) => n.id),
  )
  if (doneIds.size) {
    const last = layers[layers.length - 1]
    const onlyDone = !!last && last.every((id) => doneIds.has(id))
    if (!onlyDone) {
      const moved: string[] = []
      for (let i = 0; i < layers.length; i++) {
        layers[i] = layers[i].filter((id) => (doneIds.has(id) ? (moved.push(id), false) : true))
      }
      const kept = layers.filter((l) => l.length)
      layers.length = 0
      layers.push(...kept, moved)
    }
  }

  const offset = laneOffsets(forward)
  const incoming = new Map<string, Edge[]>()
  for (const e of forward) {
    const list = incoming.get(e.target)
    if (list) list.push(e)
    else incoming.set(e.target, [e])
  }

  // The ends of a loop leave and enter on the loop side, so nothing may lie
  // between them and the corridor: they go outermost in their layer.
  const loopEnds = new Set<string>()
  for (const e of inFlow) if (feedback.has(e.id)) loopEnds.add(e.source).add(e.target)

  const lane = new Map<string, number>()
  const order = new Map(ids.map((id, i) => [id, i]))
  for (const layer of layers) {
    const wanted = layer.map((id, i) => {
      const ins = (incoming.get(id) || []).filter((e) => lane.has(e.source))
      const value = ins.length
        ? ins.reduce((sum, e) => sum + lane.get(e.source)! + (offset.get(e.id) || 0), 0) / ins.length
        : i - (layer.length - 1) / 2
      return { id, value }
    })
    wanted.sort((a, b) => a.value - b.value || order.get(a.id)! - order.get(b.id)!)
    // At least one lane apart; then centred on what the layer wanted.
    const placed: number[] = []
    for (const w of wanted) {
      const prev = placed.length ? placed[placed.length - 1] : -Infinity
      placed.push(Math.max(w.value, prev + 1))
    }
    const shift =
      wanted.reduce((s, w) => s + w.value, 0) / wanted.length -
      placed.reduce((s, v) => s + v, 0) / placed.length
    const arranged = [...wanted.filter((w) => !loopEnds.has(w.id)), ...wanted.filter((w) => loopEnds.has(w.id))]
    arranged.forEach((w, i) => lane.set(w.id, placed[i] + shift))
  }

  const td = opts.dir === 'TD'
  const sizes = new Map(nodes.map((n) => [n.id, nodeSize(n)]))
  // Along the flow a node's extent is its height in TD and its width in LR.
  const along = (id: string) => (td ? sizes.get(id)!.height : sizes.get(id)!.width)
  const across = (id: string) => (td ? sizes.get(id)!.width : sizes.get(id)!.height)
  // A bar is stretched over its branches afterwards (stretchBars): its length sets no lane width.
  const isBar = new Set(nodes.filter((n) => isBarNode(n)).map((n) => n.id))
  const laneSize = Math.max(0, ...ids.filter((id) => !isBar.has(id)).map(across)) + opts.laneGap
  const positions: Record<string, { x: number; y: number }> = {}
  let cursor = td ? opts.origin.y : opts.origin.x
  for (const layer of layers) {
    const band = Math.max(0, ...layer.map(along))
    for (const id of layer) {
      const mid = (td ? opts.origin.x : opts.origin.y) + lane.get(id)! * laneSize
      const a = cursor + (band - along(id)) / 2
      const c = mid - across(id) / 2
      positions[id] = td ? { x: c, y: a } : { x: a, y: c }
    }
    cursor += band + opts.layerGap
  }
  return positions
}

/** A bar reaches this far beyond the midpoints of its outermost branches. */
export const BAR_REACH = 40

/** Place and size of a node. */
export type NodeBox = { x: number; y: number; width: number; height: number }

/**
 * The bars (fork and join) of a laid-out flow, stretched across their branches: as long as
 * the midpoints of the branches are apart, plus BAR_REACH, never shorter than they are, and
 * centred on those midpoints. A fork's branches are the steps it leads to, a join's the steps
 * that lead into it; a step on the wrong side of the bar (a loop) is not one. Only bars are
 * returned. They are already drawn across `dir` (wide in TD, tall in LR) and keep their
 * thickness and their place along the flow.
 */
export function stretchBars(
  nodes: Node[],
  edges: Edge[],
  positions: Record<string, { x: number; y: number }>,
  dir: FlowDirection,
): Record<string, NodeBox> {
  const td = dir === 'TD'
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const centreOf = (id: string) => {
    const { width, height } = nodeSize(byId.get(id)!)
    const p = positions[id]
    return { x: p.x + width / 2, y: p.y + height / 2 }
  }
  const out: Record<string, NodeBox> = {}
  for (const n of nodes) {
    if (!isBarNode(n)) continue
    const kind = (n.data as { controlKind?: string }).controlKind
    const p = positions[n.id]
    if (!p) continue
    const size = nodeSize(n)
    const barAlong = td ? centreOf(n.id).y : centreOf(n.id).x
    const mids: number[] = []
    for (const e of edges) {
      const other = kind === 'fork' ? (e.source === n.id ? e.target : null) : e.target === n.id ? e.source : null
      if (!other || !byId.has(other) || !positions[other]) continue
      const c = centreOf(other)
      const along = td ? c.y : c.x
      if (kind === 'fork' ? along <= barAlong : along >= barAlong) continue
      mids.push(td ? c.x : c.y)
    }
    const length = td ? size.width : size.height
    const lo = Math.min(...mids)
    const hi = Math.max(...mids)
    const stretched = mids.length ? Math.max(length, hi - lo + BAR_REACH) : length
    const middle = mids.length ? (lo + hi) / 2 : td ? p.x + size.width / 2 : p.y + size.height / 2
    out[n.id] = td
      ? { x: middle - stretched / 2, y: p.y, width: stretched, height: size.height }
      : { x: p.x, y: middle - stretched / 2, width: size.width, height: stretched }
  }
  return out
}

/** Top-down layout of a flow; see layoutFlow. */
export function layoutFlowTopDown(
  nodes: Node[],
  edges: Edge[],
  startId: string | undefined,
  opts: FlowLayoutOptions,
): Record<string, { x: number; y: number }> {
  return layoutFlow(nodes, edges, startId, {
    dir: 'TD',
    origin: { x: opts.centerX, y: opts.top },
    layerGap: opts.rowGap,
    laneGap: opts.laneGap,
  })
}

/** Clear space between the nodes of a loop and its corridor. */
export const LOOP_GAP = 24
/** Distance between the corridors of nested loops. */
export const LOOP_STEP = 16

function box(n: Node): { x: number; y: number; w: number; h: number } {
  const { width, height } = nodeSize(n)
  return { x: n.position.x, y: n.position.y, w: width, h: height }
}

/**
 * Routes the loop edges of an oriented flow beside it: TD on the right
 * (leave and enter on the right side), LR below. The corridor lies outside
 * every node in the band the loop spans, as `pathOptions.offset` of the
 * smoothstep edge; nested loops step outwards. The one other branch of a
 * looping decision goes straight on. Other edges are returned as they are,
 * and so are the edges in `keep` (saved sides): a kept loop edge is no loop.
 */
export function routeFlowLoops(
  nodes: Node[],
  edges: Edge[],
  feedbackIds: Set<string>,
  dir: FlowDirection,
  keep: Set<string> = new Set(),
): Edge[] {
  const feedback = keep.size ? new Set([...feedbackIds].filter((id) => !keep.has(id))) : feedbackIds
  if (!feedback.size) return edges
  const td = dir === 'TD'
  const byId = new Map(nodes.map((n) => [n.id, n]))
  // The band a loop spans along the flow, and where its ends are.
  const loops = edges
    .filter((e) => feedback.has(e.id) && byId.has(e.source) && byId.has(e.target))
    .map((e) => {
      const s = box(byId.get(e.source)!)
      const t = box(byId.get(e.target)!)
      const lo = td ? Math.min(s.y, t.y) : Math.min(s.x, t.x)
      const hi = td ? Math.max(s.y + s.h, t.y + t.h) : Math.max(s.x + s.w, t.x + t.w)
      const edgeOut = td ? Math.max(s.x + s.w, t.x + t.w) : Math.max(s.y + s.h, t.y + t.h)
      return { e, lo, hi, edgeOut }
    })
  const loopOut = new Map<string, number>()
  for (const l of loops) {
    let reach = l.edgeOut
    for (const n of nodes) {
      const b = box(n)
      const from = td ? b.y : b.x
      const to = td ? b.y + b.h : b.x + b.w
      if (to > l.lo && from < l.hi) reach = Math.max(reach, td ? b.x + b.w : b.y + b.h)
    }
    loopOut.set(l.e.id, reach)
  }
  // Tracks: loops whose bands overlap never share one, and a loop lies outside
  // every loop nested in it. Smaller bands first.
  const track = new Map<string, number>()
  const overlap = (a: (typeof loops)[number], b: (typeof loops)[number]) => a.lo < b.hi && b.lo < a.hi
  const nestedIn = (o: (typeof loops)[number], l: (typeof loops)[number]) =>
    o.lo >= l.lo && o.hi <= l.hi && (o.lo > l.lo || o.hi < l.hi)
  const bySize = [...loops].sort((a, b) => a.hi - a.lo - (b.hi - b.lo) || a.lo - b.lo)
  for (const l of bySize) {
    const used = new Set(
      bySize.filter((o) => o !== l && track.has(o.e.id) && overlap(o, l)).map((o) => track.get(o.e.id)!),
    )
    let t = Math.max(-1, ...bySize.filter((o) => track.has(o.e.id) && nestedIn(o, l)).map((o) => track.get(o.e.id)!)) + 1
    while (used.has(t)) t++
    track.set(l.e.id, t)
  }
  for (const l of loops) {
    const corridor = loopOut.get(l.e.id)! + LOOP_GAP + track.get(l.e.id)! * LOOP_STEP
    loopOut.set(l.e.id, Math.max(LOOP_GAP, corridor - l.edgeOut))
  }

  const loopingDecisions = new Set(
    loops.filter((l) => isDecisionNode(byId.get(l.e.source))).map((l) => l.e.source),
  )
  const forwardOut = new Map<string, number>()
  for (const e of edges) {
    if (!feedback.has(e.id)) forwardOut.set(e.source, (forwardOut.get(e.source) || 0) + 1)
  }
  return edges.map((e) => {
    if (feedback.has(e.id) && loopOut.has(e.id)) {
      // A merge has the decision's handles, not an action's.
      const decision = hasDiamondHandles(byId.get(e.source))
      return {
        ...e,
        sourceHandle: td ? (decision ? 'out-right' : 'out') : decision ? 'out-bottom' : 'bottom',
        targetHandle: td ? 'in-right' : 'in-bottom',
        type: 'smoothstep',
        pathOptions: { offset: loopOut.get(e.id) },
        data: { ...((e.data || {}) as Record<string, unknown>), feedback: true },
      } as Edge
    }
    // The layout keeps that branch in the decision's lane.
    if (!feedback.has(e.id) && !keep.has(e.id) && loopingDecisions.has(e.source) && forwardOut.get(e.source) === 1) {
      return { ...e, sourceHandle: td ? 'out-bottom' : 'out-right' }
    }
    return e
  })
}

/**
 * Direction of a laid-out flow: TD when its edges mostly run down, LR when
 * they mostly run right, from the centres of their ends. A loop edge runs
 * against the flow and is not counted, nor is an edge at a bar (`bar` gives the direction its
 * box says, or undefined for a node that is none); when only bar edges are left, the bars decide.
 * Null when nothing runs anywhere.
 */
export function savedFlowDir(
  center: (id: string) => { x: number; y: number } | undefined,
  edges: Pick<Edge, 'id' | 'source' | 'target'>[],
  feedback: Set<string>,
  bar: (id: string) => FlowDirection | null | undefined = () => undefined,
): FlowDirection | null {
  let dx = 0
  let dy = 0
  let td = 0
  let lr = 0
  for (const e of edges) {
    if (feedback.has(e.id)) continue
    // The edges of a bar run sideways to its branches whatever the flow does: they do not
    // count, but each says which way its bar lies (wide: TD, tall: LR) in case none else is left.
    const ends = [bar(e.source), bar(e.target)]
    if (ends.some((d) => d !== undefined)) {
      for (const d of ends) {
        if (d === 'TD') td++
        else if (d === 'LR') lr++
      }
      continue
    }
    const a = center(e.source)
    const b = center(e.target)
    if (!a || !b) continue
    dx += Math.abs(b.x - a.x)
    dy += Math.abs(b.y - a.y)
  }
  if (dx === 0 && dy === 0) return td === lr ? null : td > lr ? 'TD' : 'LR'
  return dy > dx ? 'TD' : 'LR'
}

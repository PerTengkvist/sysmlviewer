import type { Edge, Node } from '@xyflow/react'
import { branchKind, dependencyLayers } from './dependencyLayout'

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

function size(n: Node): { width: number; height: number } {
  return { width: Number(n.style?.width) || 0, height: Number(n.style?.height) || 0 }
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
    wanted.forEach((w, i) => lane.set(w.id, placed[i] + shift))
  }

  const td = opts.dir === 'TD'
  const sizes = new Map(nodes.map((n) => [n.id, size(n)]))
  // Along the flow a node's extent is its height in TD and its width in LR.
  const along = (id: string) => (td ? sizes.get(id)!.height : sizes.get(id)!.width)
  const across = (id: string) => (td ? sizes.get(id)!.width : sizes.get(id)!.height)
  const laneSize = Math.max(0, ...ids.map(across)) + opts.laneGap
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

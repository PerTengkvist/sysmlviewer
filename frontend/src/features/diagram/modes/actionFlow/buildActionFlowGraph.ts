import type { Edge, Node } from '@xyflow/react'
import { MarkerType } from '@xyflow/react'
import type { SemanticElement, ViewPayload } from '../../../../api'
import type { ViewMode } from '../../../../settings'
import { edgeStrokeStyle } from '../../elementStyle'
import type { RedrawDirection } from '../../layout/dependencyLayout'
import { orientEdgeHandles } from '../../layout/dependencyLayout'
import { feedbackEdgeIds, layoutFlow, routeFlowLoops, savedFlowDir, stretchBars, type FlowLayoutParams } from '../../layout/flowLayout'
import type { HighlightOpts } from '../sequence/buildSequenceGraph'
import type { ActionNodeData } from './ActionNode'
import { fixedActionNodeSize, savedBarSpan } from './actionNodeSize'
import { branchHints, controlKind, isAnonymousControl } from './controlNodes'
import { flowHandleId, flowShape, loopSide } from './flowHandles'

/**
 * Placement of a flow that has no layout of its own: the middle lane's centre
 * line (`cross`) and the first layer's start (`along`), as in layoutFlow.
 */
const ACTION_FLOW_LAYOUT = { along: 48, cross: 240, layerGap: 40, laneGap: 60 }

/** The parameters of layoutFlow for an action flow in `dir`; `order` is the edges' model order. */
export function actionFlowLayoutParams(
  dir: RedrawDirection,
  order?: Map<string, number>,
): FlowLayoutParams {
  const { along, cross, layerGap, laneGap } = ACTION_FLOW_LAYOUT
  return {
    dir,
    origin: dir === 'TD' ? { x: cross, y: along } : { x: along, y: cross },
    layerGap,
    laneGap,
    order,
  }
}

export function prettyLabel(name: string, isDecision: boolean): string {
  const spaced = name.includes(' ')
    ? name
    : name
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/^./, (c) => c.toUpperCase())
  if (isDecision && !spaced.trim().endsWith('?')) return `${spaced}?`
  return spaced
}

function isStartEl(el: SemanticElement): boolean {
  const lower = el.name.toLowerCase()
  return lower === 'start' || el.typeRef === 'start'
}

function isDoneEl(el: SemanticElement): boolean {
  const lower = el.name.toLowerCase()
  return (
    lower === 'done' ||
    lower === 'end' ||
    lower === 'stop' ||
    el.typeRef === 'done'
  )
}

function isDecisionEl(
  el: SemanticElement,
  outgoingCount = 0,
): boolean {
  const t = (el.typeRef || '').toLowerCase()
  if (t === 'decision' || t === 'condition' || t === 'decide') return true
  // Fallback: branching node (2+ outgoing successions) renders as decision
  return outgoingCount >= 2
}

/** Extra node height for the ⟨performer⟩ row, so a two-line name still fits. */
const PERFORMER_ROW_H = 34

export function edgeLabel(succ: SemanticElement): string {
  // A branch out of a `decide`: `if g then x;` and `else x;`.
  if (succ.isElse) return '[else]'
  if (succ.guard) return `[${succ.guard}]`
  const n = succ.name.toLowerCase()
  // `then if g then a else b;` is parsed into `if_g_yes` / `if_g_else`.
  if (n === 'yes' || n.endsWith('_yes')) return 'YES'
  if (n === 'no' || n.endsWith('_no') || n.endsWith('_else')) return 'NO'
  // Generated succession names (`s1`, `succ1`) carry no meaning.
  if (/^(s|succ)\d+$/i.test(succ.name)) return ''
  return succ.name
}

export function buildActionFlowGraph(
  view: ViewPayload,
  viewMode: ViewMode,
  flowDir: RedrawDirection = 'LR',
  highlight: HighlightOpts = {},
): { nodes: Node[]; edges: Edge[] } {
  const selectedConnectionColor = highlight.selectedConnectionColor ?? '#2563eb'
  const selectedConnectionLinewidthFactor =
    highlight.selectedConnectionLinewidthFactor ?? 3
  const { semantic, visualization } = view
  const rootId = view.view.rootArtifactId
  const performerNames = (actionId: string): string[] | undefined => {
    const parts = view.performers?.[actionId]
    if (!parts?.length) return undefined
    return parts.map((pid) => semantic[pid]?.name ?? pid.split('::').pop() ?? pid)
  }

  const actions = Object.values(semantic).filter(
    (e) => e.kind === 'action' && e.parentId === rootId,
  )

  // Model order: the order of the root's children, then anything else by id.
  const modelOrder = new Map((semantic[rootId]?.children ?? []).map((cid, i) => [cid, i]))
  const successions = Object.values(semantic)
    .filter((e) => e.kind === 'succession' && e.parentId === rootId)
    .sort(
      (a, b) =>
        (modelOrder.get(a.id) ?? Infinity) - (modelOrder.get(b.id) ?? Infinity) ||
        a.id.localeCompare(b.id),
    )
  const start =
    actions.find(isStartEl) ||
    actions.find((a) => !successions.some((s) => s.targetId === a.id))
  const actionIds = new Set(actions.map((a) => a.id))
  const hints = branchHints(successions)
  const branchHandle = (s: SemanticElement): 'yes' | 'no' | undefined => {
    const label = edgeLabel(s)
    return hints.get(s.id) ?? (label === 'YES' ? 'yes' : label === 'NO' ? 'no' : undefined)
  }
  const flowEdges: Edge[] = successions
    .filter((s) => s.sourceId && s.targetId && actionIds.has(s.sourceId) && actionIds.has(s.targetId))
    .map((s) => {
      // The branch hint the lanes are read from.
      return { id: s.id, source: s.sourceId!, target: s.targetId!, sourceHandle: branchHandle(s) }
    })
  const edgeOrder = new Map(successions.map((s, i) => [s.id, i]))
  const feedback = feedbackEdgeIds(flowEdges, start?.id, edgeOrder)

  if (view.hasViewLayout) {
    // The direction is not stored with the view, so a top-down layout would
    // otherwise reopen with left/right handles. Only the view's own layout
    // counts: the backend also sends project default positions.
    const saved = visualization.nodes
    if (actions.length && actions.every((a) => saved[a.id])) {
      const center = (id: string) => {
        const n = saved[id]
        return n ? { x: n.x + (n.width || 0) / 2, y: n.y + (n.height || 0) / 2 } : undefined
      }
      // A bar lies across the flow: wide in TD, tall in LR.
      const bars = new Map(
        actions
          .filter((a) => ['fork', 'join'].includes(controlKind(a) ?? ''))
          .map((a) => {
            const { width = 0, height = 0 } = saved[a.id] ?? {}
            return [a.id, width > height ? 'TD' : height > width ? 'LR' : null] as const
          }),
      )
      flowDir = savedFlowDir(center, flowEdges, feedback, (id) => bars.get(id)) ?? flowDir
    }
  }

  const outs = new Map<string, SemanticElement[]>()
  for (const s of successions) {
    if (!s.sourceId) continue
    const list = outs.get(s.sourceId) || []
    list.push(s)
    outs.set(s.sourceId, list)
  }

  const nodes: Node[] = actions.map((act) => {
    const viz = visualization.nodes[act.id]
    // An explicit fork, join or merge is that, whatever its name (`join stop;`).
    const control = controlKind(act)
    const named = control === 'fork' || control === 'join' || control === 'merge'
    const startNode = !named && isStartEl(act)
    const doneNode = !named && isDoneEl(act)
    const outCount = (outs.get(act.id) || []).length
    const kind = startNode || doneNode ? null : controlKind(act)
    // A control node is what its type says, however many successions leave it.
    const decisionNode = !startNode && !doneNode && (kind ? kind === 'decide' : isDecisionEl(act, outCount))
    const performedBy =
      startNode || doneNode || decisionNode || kind ? undefined : performerNames(act.id)
    const data: ActionNodeData = {
      // An anonymous control node (`then fork;`) has no name to show.
      label: kind && isAnonymousControl(act) ? '' : prettyLabel(act.name, decisionNode),
      artifactId: act.id,
      isStart: startNode,
      isDone: doneNode,
      isDecision: decisionNode,
      ...(kind ? { controlKind: kind } : {}),
      flowDir,
      formatStyle: viz?.style,
      viewMode,
      ...(performedBy ? { performedBy } : {}),
    }
    // Start, done and decision keep their own size even if old viz exists.
    const fixed = fixedActionNodeSize({
      isStart: startNode,
      isDone: doneNode,
      isDecision: decisionNode,
      isBar: kind === 'fork' || kind === 'join',
      isMerge: kind === 'merge',
      flowDir,
      // Only the length of a bar is read from the view's own layout.
      span: savedBarSpan(view.hasViewLayout ? viz : undefined),
    })
    const defaultW = 150
    const defaultH = 56 + (performedBy ? PERFORMER_ROW_H : 0)
    return {
      id: act.id,
      type: 'action',
      position: { x: 0, y: 0 },
      style: fixed ?? {
        width: viz?.width && viz.width >= 20 ? viz.width : defaultW,
        height:
          viz?.height && viz.height >= 20
            ? // A saved height from before the performer row still fits it.
              performedBy
              ? Math.max(viz.height, defaultH)
              : viz.height
            : defaultH,
      },
      data,
    }
  })

  // Positions: the view's own layout as saved, else the flow layout (the
  // project default positions know nothing of the flow). A step the saved
  // layout lacks is placed by the flow layout too.
  const placed = layoutFlow(nodes, flowEdges, start?.id, actionFlowLayoutParams(flowDir, edgeOrder))
  // Bars the layout placed are stretched over their branches.
  const stretched = stretchBars(nodes, flowEdges, placed, flowDir)
  for (const n of nodes) {
    const viz = view.hasViewLayout ? visualization.nodes[n.id] : undefined
    n.position = { x: viz?.x ?? placed[n.id].x, y: viz?.y ?? placed[n.id].y }
    const bar = stretched[n.id]
    if (bar && viz?.x === undefined) {
      n.position = { x: bar.x, y: bar.y }
      n.style = { ...n.style, width: bar.width, height: bar.height }
    }
  }

  const idSet = new Set(nodes.map((n) => n.id))
  const rawEdges: Edge[] = successions
    .map((s) => {
      const src = s.sourceId || ''
      const tgt = s.targetId || ''
      if (!idSet.has(src) || !idSet.has(tgt)) return null
      const stroke = edgeStrokeStyle(visualization.edges[s.id]?.style, viewMode)
      const label = edgeLabel(s)
      return {
        id: s.id,
        source: src,
        target: tgt,
        sourceHandle: branchHandle(s) ?? 'out',
        targetHandle: 'in',
        type: 'smoothstep',
        label: label || undefined,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 14,
          height: 14,
          color: stroke.stroke,
        },
        style: { stroke: stroke.stroke, strokeWidth: stroke.strokeWidth },
        labelStyle: { fill: stroke.color || undefined, fontSize: 11, fontWeight: 600 },
        labelBgStyle: { fill: 'var(--canvas)', fillOpacity: 0.85 },
        labelBgPadding: [4, 2] as [number, number],
        data: {
          selectedColor: selectedConnectionColor,
          selectedFactor: selectedConnectionLinewidthFactor,
        },
      } as Edge
    })
    .filter((e): e is Edge => e !== null)

  // Sides saved by Redraw: Connections replace the handles chosen here. A loop
  // saved on the loop side is still drawn as a loop; a line saved on any
  // other side is a plain line.
  const oriented = orientEdgeHandles(rawEdges, flowDir, nodes)
  const shapeOf = new Map(nodes.map((n) => [n.id, flowShape(n.data as ActionNodeData)]))
  const loop = loopSide(flowDir)
  const keep = new Set<string>()
  const placedEdges = oriented.map((e) => {
    const saved = visualization.edges[e.id]
    if (!saved?.sourceSide || !saved.targetSide) return e
    if (feedback.has(e.id) && saved.sourceSide === loop && saved.targetSide === loop) return e
    const sourceHandle = flowHandleId(shapeOf.get(e.source)!, 'source', saved.sourceSide)
    const targetHandle = flowHandleId(shapeOf.get(e.target)!, 'target', saved.targetSide)
    if (!sourceHandle || !targetHandle) return e
    keep.add(e.id)
    return { ...e, sourceHandle, targetHandle, data: { ...((e.data || {}) as Record<string, unknown>), savedSides: true } }
  })
  return { nodes, edges: routeFlowLoops(nodes, placedEdges, feedback, flowDir, keep) }
}

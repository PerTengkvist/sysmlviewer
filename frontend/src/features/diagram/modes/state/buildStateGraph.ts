import type { Edge, Node } from '@xyflow/react'
import { MarkerType } from '@xyflow/react'
import type { ViewPayload } from '../../../../api'
import type { ViewMode } from '../../../../settings'
import { edgeStrokeStyle } from '../../elementStyle'
import type { HighlightOpts } from '../sequence/buildSequenceGraph'
import type { StateAction, StateNodeData } from './StateNode'
import { transitionLabel } from './transitionLabel'

const COL_W = 200
const ROW_H = 110
const LEFT = 80
const TOP = 60
const STATE_H = 72
const ACTION_ROW_H = 18
const ACTION_ORDER = ['entry', 'do', 'exit'] as const

/** The entry / do / exit actions of a state (its ACTION children), in that order. */
function stateActions(semantic: ViewPayload['semantic'], stateId: string): StateAction[] {
  const rows: StateAction[] = []
  for (const e of Object.values(semantic)) {
    if (e.kind !== 'action' || e.parentId !== stateId) continue
    const kind = ACTION_ORDER.find((k) => e.metadataKeywords?.includes(k))
    if (kind) rows.push({ kind, label: e.name || e.typeRef || '' })
  }
  return rows.sort((a, b) => ACTION_ORDER.indexOf(a.kind) - ACTION_ORDER.indexOf(b.kind))
}

export function buildStateGraph(
  view: ViewPayload,
  viewMode: ViewMode,
  highlight: HighlightOpts = {},
): { nodes: Node[]; edges: Edge[] } {
  const selectedConnectionColor = highlight.selectedConnectionColor ?? '#2563eb'
  const selectedConnectionLinewidthFactor =
    highlight.selectedConnectionLinewidthFactor ?? 3
  const { semantic, visualization } = view
  const rootId = view.view.rootArtifactId

  const states = Object.values(semantic)
    .filter((e) => e.kind === 'state' && e.parentId === rootId)
    .sort((a, b) => a.id.localeCompare(b.id))

  const transitions = Object.values(semantic)
    .filter((e) => e.kind === 'transition' && e.parentId === rootId)
    .sort((a, b) => a.id.localeCompare(b.id))

  const nodes: Node[] = states.map((st, index) => {
    const viz = visualization.nodes[st.id]
    const lower = st.name.toLowerCase()
    const isInitial = lower === 'initial' || st.typeRef === 'initial'
    const isFinal = lower === 'final' || lower === 'done' || st.typeRef === 'final'
    const cols = Math.max(1, Math.min(3, states.length))
    const col = index % cols
    const row = Math.floor(index / cols)
    const actions = isInitial || isFinal ? [] : stateActions(semantic, st.id)
    const height = Math.max(viz?.height ?? STATE_H, STATE_H + ACTION_ROW_H * actions.length)
    const data: StateNodeData = {
      label: st.name,
      artifactId: st.id,
      isInitial,
      isFinal,
      actions,
      formatStyle: viz?.style,
      viewMode,
    }
    return {
      id: st.id,
      type: 'state',
      position: {
        x: viz?.x ?? LEFT + col * COL_W,
        y: viz?.y ?? TOP + row * ROW_H,
      },
      style: {
        width: isInitial || isFinal ? 28 : (viz?.width ?? 140),
        height: isInitial || isFinal ? 28 : height,
      },
      data,
    }
  })

  const idSet = new Set(nodes.map((n) => n.id))
  const edges: Edge[] = transitions
    .map((tr) => {
      const src = tr.sourceId || ''
      const tgt = tr.targetId || ''
      if (!idSet.has(src) || !idSet.has(tgt)) return null
      const stroke = edgeStrokeStyle(visualization.edges[tr.id]?.style, viewMode)
      return {
        id: tr.id,
        source: src,
        target: tgt,
        sourceHandle: 'out',
        targetHandle: 'in',
        type: 'smoothstep',
        label: transitionLabel(tr),
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
        style: { stroke: stroke.stroke, strokeWidth: stroke.strokeWidth },
        labelBgStyle: { fill: 'var(--canvas)', fillOpacity: 0.85 },
        labelBgPadding: [4, 2] as [number, number],
        data: {
          selectedColor: selectedConnectionColor,
          selectedFactor: selectedConnectionLinewidthFactor,
        },
      } as Edge
    })
    .filter((e): e is Edge => e !== null)

  return { nodes, edges }
}

import {
  Background,
  ConnectionLineType,
  ConnectionMode,
  Controls,
  MiniMap,
  ReactFlow,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeTypes,
  type EdgeTypes,
  type OnConnect,
  type OnNodeDrag,
  type OnNodesChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react'
import type {
  ArtifactKind,
  DiagramMode,
  LayoutScope,
  PortSide,
  RoutingType,
  SemanticElement,
  SequenceLayout,
  RealizationMatrixLayout,
  UseCaseRealizationLayout,
  RealizationLaneMode,
  ViewPayload,
  ViewSnapshot,
  VisualizationEdge,
  VisualizationNode,
} from '../../api'
import { EDGE_LABEL_TEXT_HEIGHT_PX, type ViewMode } from '../../settings'
import type { ProjectSheet } from '../sheet/sheet'
import { paperSizeMm } from '../sheet/sheet'
import { PartNode, type PartNodeData } from './PartNode'
import { PortAnnotationNode } from './PortAnnotationNode'
import { SysmlEdge, type SysmlEdgeData } from './InternalEdge'
import { DisplayedRoutesContext, type DisplayedRoutes } from './displayedRoutes'
import {
  buildDragStopPatch,
  buildResizeEndPatch,
  mergeMovedNodes,
  withDescendants,
} from './persistGeometry'
import { buildViewSnapshot } from '../save/buildViewSnapshot'
import {
  HighlightedSmoothStepEdge,
  HighlightedStraightEdge,
} from './selectableEdge'
import { applyRelationEndDrag } from './applyRelationEndDrag'
import { selectionIdForPaneClick } from './canvasSelection'
import { edgeStackZIndex } from './edgeEditZIndex'
import { filterViewPayload } from './viewFilters'
import { downloadText } from './downloadText'
import { LayoutWizardDialog } from './LayoutWizardDialog'
import type { LayoutArtefact } from './layoutWizard'
import { resolveAnchors, type BoundaryAnchor } from './boundaryAnchors'
import {
  alignDirectConnection,
  canAlignDirectConnection,
  type ConnectionAlignMode,
  type PartBox,
} from './layout/align'
import {
  alignFlowSelection,
  applyAlignPatchToFlowNodes,
} from './layout/alignFlowSelection'
import { bulkOp, type BulkCommand } from './bulkOps'
import { isEditLocked, lockTargets } from './editLock'
import {
  translateFlowBounds,
  translatePoints,
  type FlowBounds,
  type Pt,
} from './edgeRouting'
import { computeUpdateJumpers } from './layout/updateJumpers'
import { keepFixedNodeSizes } from './layout/layoutNodes'
import { layoutBoundaryId } from './layout/layoutBoundary'
import { applySavedGeometry } from './applySavedGeometry'
import { diagramFitOptions, diagramZoomLimits } from './diagramZoom'
import {
  applyPortMovesToNodes,
  type PortMove,
} from './layout/portGroupMove'
import { IconToolbarButton } from './IconToolbarButton'
import { TOOLBAR_ICONS } from './iconRef'
import { PortMarqueeLayer } from './PortMarqueeLayer'
import { PortGrabLayer } from './PortGrabLayer'
import {
  applyPortLabelMoveToNodes,
  syncPortLabelOffsets,
  type PortLabelOffset,
} from './portLabelOffset'
import { VizHistory } from './vizHistory'
import { collectFlipPortMoves } from './layout/flipPortPlacement'
import { collectDistributePortMoves } from './layout/distributePorts'
import { distributeFlowSelection } from './layout/distributeNodes'
import { arrangeableNodeIds } from './layout/arrangeableNodes'
import { allDiagramIds, handleCanvasShortcut } from './canvasShortcuts'
import { EdgeMarkerDefs } from './EdgeMarkerDefs'
import {
  absoluteNodeOrigin,
  applyRelationHandlesToNodes,
  buildStructureGraph,
  orientRelationBoundaryHandles,
} from './modes/structure/buildStructureGraph'
import { relativePositionFromFlow } from './nestedPartPosition'
import { buildSequenceGraph } from './modes/sequence/buildSequenceGraph'
import { relayoutSequenceNodes } from './modes/sequence/relayoutSequenceNodes'
import {
  LIFELINE_TOP,
  layoutSequence,
  minLifelineWidth,
  orderAfterDrop,
} from './modes/sequence/sequenceLayout'
import { LifelineNode } from './modes/sequence/LifelineNode'
import { MessageEdge } from './modes/sequence/MessageEdge'
import { buildStateGraph } from './modes/state/buildStateGraph'
import { StateNode } from './modes/state/StateNode'
import { buildActionFlowGraph } from './modes/actionFlow/buildActionFlowGraph'
import { ActionNode } from './modes/actionFlow/ActionNode'
import { completeFlowLayoutPatch } from './modes/actionFlow/completeFlowLayout'
import { flowStartId, redrawActionFlow } from './modes/actionFlow/redrawActionFlow'
import { redrawFlowConnections } from './modes/actionFlow/redrawFlowConnections'
import { buildTreeGraph } from './modes/tree/buildTreeGraph'
import { TreeDiagramNode } from './modes/tree/TreeNode'
import { buildAllocationGraph } from './modes/allocation/buildAllocationGraph'
import { ChainNode } from './modes/realization/ChainNode'
import {
  buildRealizationChain,
  redrawRealizationChain,
} from './modes/realization/buildRealizationChain'
import {
  buildUseCaseRealizationGraph,
  layoutAfterDrop,
  layoutAfterResize,
} from './modes/realization/buildUseCaseRealizationGraph'
import { LaneGroupNode, LaneNode } from './modes/realization/LaneNode'
import { RequirementNode } from './modes/requirements/RequirementNode'
import { buildRealizationMatrix } from './modes/realization/buildRealizationMatrix'
import { RealizationMatrix } from './modes/realization/RealizationMatrix'
import {
  matrixFileName,
  matrixOptions,
} from './modes/realization/matrixSelection'
import { buildRequirementRows } from './modes/requirements/buildRequirementRows'
import { RequirementTable } from './modes/requirements/RequirementTable'
import { ActorNode } from './modes/useCase/ActorNode'
import { UseCaseNode } from './modes/useCase/UseCaseNode'
import { buildUseCaseGraph } from './modes/useCase/buildUseCaseGraph'
import { redrawUseCaseRelations } from './modes/useCase/redrawUseCaseRelations'
import {
  hasRedrawableRelations,
  redrawStructureRelations,
} from './layout/redrawStructureRelations'
import {
  layoutByDependency,
  orientEdgeHandles,
  type RedrawDirection,
} from './layout/dependencyLayout'
import { boundaryFlowBounds, syncInternalEdgeBounds } from './layout/connectionRouting'
import { AutoLayoutDialog } from './AutoLayoutDialog'
import {
  clampHierarchicOptions,
  DEFAULT_AUTO_LAYOUT_DIRECTIVES,
  hierarchicDirectionForLayers,
  layerDirectionForHierarchic,
  type AutoLayoutDirectives,
} from './layout/autoLayoutOptions'
import { asAngularForLayout } from './layout/elkStructureLayout'
import {
  layoutEdgesFor,
  resolveLayoutEdgeKinds,
  type LayoutEdgeKinds,
} from './layout/layoutEdgeKinds'
import { buildScopeConstraints, normalizeLayoutScopes } from './layoutScopes'
import { planStructureRoutes } from './layout/layoutRouter'
import { handleVisibilityClass, useOptionKeyHeld } from './optionKey'
import { flowViewportBounds } from './layout/layoutNormalize'
import {
  changedEdgeAttachments,
  changedNodeAnchors,
  preserveExistingGeometry,
  withoutRestoredAttachments,
} from './preserveDiagramGeometry'
import {
  applyDimensionChangesToStyle,
  nodeBoxSize,
  nodeExtentSize,
} from './resizeSync'
import {
  diagramElementToPngBlob,
  waitFrames,
  writeImageBlobToClipboard,
} from './copyDiagramImage'

/** Undo sends these so attachments a later redraw added are removed. */
const CLEARED_ATTACHMENT = {
  sourceSide: null,
  sourceOffset: null,
  sourceAnchorId: null,
  targetSide: null,
  targetOffset: null,
  targetAnchorId: null,
} as unknown as Partial<VisualizationEdge>

function sameEdgeKinds(
  a: LayoutEdgeKinds,
  b: LayoutEdgeKinds | null | undefined,
): boolean {
  return (
    !!b &&
    a.connections === b.connections &&
    a.bindings === b.bindings &&
    a.relations === b.relations
  )
}

/** All custom types registered together — React Flow caches nodeTypes on mount. */
const allNodeTypes: NodeTypes = {
  part: PartNode,
  portAnnotation: PortAnnotationNode,
  lifeline: LifelineNode,
  state: StateNode,
  action: ActionNode,
  tree: TreeDiagramNode,
  requirement: RequirementNode,
  useCase: UseCaseNode,
  actor: ActorNode,
  chain: ChainNode,
  lane: LaneNode,
  laneGroup: LaneGroupNode,
}

const allEdgeTypes: EdgeTypes = {
  sysml: SysmlEdge,
  message: MessageEdge,
  smoothstep: HighlightedSmoothStepEdge,
  straight: HighlightedStraightEdge,
}

/** Expose React Flow APIs to the parent (outside <ReactFlow> tree). */
function ViewportApiBridge({
  apiRef,
}: {
  apiRef: MutableRefObject<{
    getViewport: () => { x: number; y: number; zoom: number }
  } | null>
}) {
  const { getViewport } = useReactFlow()
  apiRef.current = { getViewport }
  return null
}

function FitViewOnViewKey({
  viewKey,
  layoutEpoch,
  onReady,
  printMode = false,
  viewportCache,
}: {
  viewKey: string | null
  layoutEpoch: number
  onReady?: () => void
  printMode?: boolean
  viewportCache: { current: Map<string, { x: number; y: number; zoom: number }> }
}) {
  const { fitView, setViewport, getNodes } = useReactFlow()
  useEffect(() => {
    if (!viewKey) return
    const viewId = viewKey.split('|')[1]
    let cancelled = false
    let readySent = false
    let raf = 0

    const signalReady = () => {
      if (cancelled || readySent || !onReady) return
      readySent = true
      onReady()
    }

    const cached = !printMode && viewId ? viewportCache.current.get(viewId) : undefined
    if (cached) {
      raf = requestAnimationFrame(() => {
        if (cancelled) return
        setViewport(cached, { duration: 0 })
        signalReady()
      })
      return () => {
        cancelled = true
        cancelAnimationFrame(raf)
      }
    }

    const doFit = () => {
      fitView({ ...diagramFitOptions(!!printMode), duration: 0 })
    }

    const run = () => {
      if (cancelled) return
      const nodes = getNodes()
      if (printMode && !nodes.length) {
        raf = requestAnimationFrame(run)
        return
      }
      doFit()
      raf = requestAnimationFrame(() => {
        if (cancelled) return
        // Re-fit after layout/measure settles (esp. print host size).
        doFit()
        raf = requestAnimationFrame(signalReady)
      })
    }

    raf = requestAnimationFrame(run)

    let ro: ResizeObserver | null = null
    if (printMode && typeof ResizeObserver !== 'undefined') {
      const pane = document.querySelector(
        '.print-diagram-canvas-host .react-flow',
      )
      if (pane) {
        ro = new ResizeObserver(() => {
          if (cancelled || readySent) return
          doFit()
        })
        ro.observe(pane)
      }
    }

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      ro?.disconnect()
    }
  }, [viewKey, layoutEpoch, fitView, setViewport, getNodes, onReady, printMode, viewportCache])
  return null
}

const REALIZATION_LANE_MODES: { id: RealizationLaneMode; label: string; title: string }[] = [
  { id: 'blackbox', label: 'Black box', title: 'The actors and the system' },
  { id: 'whitebox', label: 'White box', title: 'One lane per function node' },
  { id: 'logical', label: 'Logical', title: 'One lane per logical part (allocate)' },
]

export const DIAGRAM_MODE_LABELS: Record<DiagramMode, string> = {
  whitebox: 'Interconnection',
  structure: 'Structure',
  sequence: 'Sequence',
  state: 'State',
  actionFlow: 'Action flow',
  tree: 'Tree',
  allocation: 'Allocation',
  requirementTable: 'Requirements table',
  useCase: 'Use case',
  realizationMatrix: 'Realization matrix',
  realizationChain: 'Realization chain',
  useCaseRealization: 'Use case realization',
}

function routingToConnectionLine(routing: RoutingType): ConnectionLineType {
  switch (routing) {
    case 'direct':
      return ConnectionLineType.Straight
    case 'spline':
      return ConnectionLineType.Bezier
    default:
      return ConnectionLineType.SmoothStep
  }
}

function portIdFromHandle(handleId: string | null | undefined): string | null {
  if (!handleId) return null
  return handleId.startsWith('target:') ? handleId.slice('target:'.length) : handleId
}

/** Port id for alignable connection ends (not relation boundary handles). */
function alignablePortId(handleId: string | null | undefined): string | null {
  const id = portIdFromHandle(handleId)
  if (!id || id.startsWith('rel-')) return null
  return id
}

function absolutePartBox(node: Node, byId: Map<string, Node>): PartBox {
  let x = node.position.x
  let y = node.position.y
  let parentId = node.parentId
  while (parentId) {
    const parent = byId.get(parentId)
    if (!parent) break
    x += parent.position.x
    y += parent.position.y
    parentId = parent.parentId
  }
  const size = nodeExtentSize(node)
  return {
    id: node.id,
    x,
    y,
    width: size.width ?? 100,
    height: size.height ?? 40,
  }
}

type DirectConnectionAlignTarget = {
  srcPart: PartBox
  tgtPart: PartBox
  srcPort: { id: string; side: PortSide; offset: number }
  tgtPort: { id: string; side: PortSide; offset: number }
}

function resolveDirectConnectionAlignTarget(
  edge: Edge,
  flowNodes: Node[],
): DirectConnectionAlignTarget | null {
  const data = (edge.data || {}) as SysmlEdgeData
  if ((data.routing || 'angular') !== 'direct') return null
  const srcPortId = alignablePortId(edge.sourceHandle)
  const tgtPortId = alignablePortId(edge.targetHandle)
  if (!srcPortId || !tgtPortId) return null
  const byId = new Map(flowNodes.map((n) => [n.id, n]))
  const srcNode = byId.get(edge.source)
  const tgtNode = byId.get(edge.target)
  if (!srcNode || !tgtNode) return null
  const srcPorts = ((srcNode.data as PartNodeData | undefined)?.ports || []) as {
    id: string
    side: PortSide
    offset: number
  }[]
  const tgtPorts = ((tgtNode.data as PartNodeData | undefined)?.ports || []) as {
    id: string
    side: PortSide
    offset: number
  }[]
  const srcPort = srcPorts.find((p) => p.id === srcPortId)
  const tgtPort = tgtPorts.find((p) => p.id === tgtPortId)
  if (!srcPort || !tgtPort) return null
  return {
    srcPart: absolutePartBox(srcNode, byId),
    tgtPart: absolutePartBox(tgtNode, byId),
    srcPort: {
      id: srcPort.id,
      side: srcPort.side || 'right',
      offset: srcPort.offset ?? 0.5,
    },
    tgtPort: {
      id: tgtPort.id,
      side: tgtPort.side || 'left',
      offset: tgtPort.offset ?? 0.5,
    },
  }
}

/** Skip auto-route on view open when saved connection geometry exists. */
function viewHasSavedConnectionLayout(
  edges: Record<string, VisualizationEdge>,
): boolean {
  return Object.values(edges).some((e) => (e.waypoints?.length ?? 0) > 0)
}

function DiagramEditToolbar({
  view,
  selectedIds,
  onNodesMoved,
  beforeMutation,
  children,
}: {
  view: ViewPayload
  selectedIds: string[]
  onNodesMoved: Props['onNodesMoved']
  beforeMutation?: () => void
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const viz = view.visualization
  const applyLock = (locked: boolean, ids: string[]) => {
    const patch = lockTargets(ids, viz.nodes, viz.edges, locked)
    if (!Object.keys(patch.nodes).length && !Object.keys(patch.edges).length) return
    beforeMutation?.()
    onNodesMoved(
      patch.nodes,
      Object.keys(patch.edges).length ? patch.edges : undefined,
    )
  }
  const allIds = [...Object.keys(viz.nodes), ...Object.keys(viz.edges)]
  const edgeSelected = selectedIds.some((id) =>
    Object.prototype.hasOwnProperty.call(viz.edges, id),
  )
  const runBulk = (command: BulkCommand) => {
    setOpen(false)
    const patch = bulkOp(command, selectedIds, viz.nodes, viz.edges)
    if (!Object.keys(patch.nodes).length && !Object.keys(patch.edges).length) return
    beforeMutation?.()
    onNodesMoved(
      patch.nodes,
      Object.keys(patch.edges).length ? patch.edges : undefined,
    )
  }
  return (
    <>
      <IconToolbarButton
        icon={TOOLBAR_ICONS.lockAll}
        title="Lock every artifact and connection in this diagram"
        onClick={() => applyLock(true, allIds)}
      />
      <IconToolbarButton
        icon={TOOLBAR_ICONS.unlockAll}
        title="Unlock every artifact and connection in this diagram"
        onClick={() => applyLock(false, allIds)}
      />
      <div className="bulk-ops">
        <button
          type="button"
          disabled={!selectedIds.length}
          aria-expanded={open}
          aria-haspopup="menu"
          title="Run one command on the selection"
          onClick={() => setOpen((value) => !value)}
        >
          Bulk
        </button>
        {open && selectedIds.length > 0 && (
          <div className="bulk-ops-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => runBulk('lock')}>
              Lock
            </button>
            <button type="button" role="menuitem" onClick={() => runBulk('unlock')}>
              Unlock
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!edgeSelected}
              onClick={() => runBulk('direct')}
            >
              Direct
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!edgeSelected}
              onClick={() => runBulk('angular')}
            >
              Angular
            </button>
          </div>
        )}
      </div>
      {children}
    </>
  )
}

const ARROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])
/** Long enough to store a run of key presses as one write. */
const ARROW_MOVE_PERSIST_MS = 250

/** Live diagram state for callers outside the canvas. */
export type DiagramCanvasApi = {
  getSnapshot: () => ViewSnapshot | null
  /** The diagram is about to be routed and saved automatically. */
  isAutoRoutePending: () => boolean
}

type Props = {
  view: ViewPayload | null
  diagramEpoch: number
  canvasApiRef?: MutableRefObject<DiagramCanvasApi | null>
  viewMode?: ViewMode
  showAttributes?: boolean
  structureNotation?: import('../../settings').StructureNotation
  nestedPortReveal?: import('../../settings').NestedPortReveal
  requirementDisplay?: import('../../settings').RequirementDisplaySettings
  /** Whole-model semantic, for traceability the view does not expose. */
  modelSemantic?: Record<string, SemanticElement>
  sheet?: ProjectSheet
  selectedConnectionColor?: string
  selectedConnectionLinewidthFactor?: number
  connectionSeparation?: number
  /** When false, hide and skip computing crossing jumpers. */
  showJumpers?: boolean
  /**
   * When true (default), include port–port bindings in Redraw / AutoLayout.
   */
  includeBindingsInRouting?: boolean
  selectedIds?: string[]
  /** Format painter active — show banner; Esc clears in App. */
  formatPaintMode?: boolean
  onSelectArtifact: (
    id: string | null,
    opts?: { shift?: boolean },
  ) => void
  onSelectionFromFlow?: (ids: string[]) => void
  onOpenView: (
    viewId: string,
    opts?: { ctrlKey?: boolean; metaKey?: boolean },
  ) => void
  onBackView?: () => void
  /** Double-click on a node; the caller decides what the kind opens. */
  onNodeDoubleClick?: (artifactId: string, kind: ArtifactKind) => void
  /** Double-click on an edge; same callback shape as nodes. */
  onEdgeDoubleClick?: (artifactId: string, kind: ArtifactKind) => void
  onNodesMoved: (
    nodes: Record<string, Partial<VisualizationNode>>,
    edges?: Record<string, Partial<VisualizationEdge>>,
    /** Set when the write belongs to a view that may no longer be open. */
    viewId?: string,
  ) => void
  /** Lets SAVE wait for work that ends in a layout write. */
  trackLayoutWrite?: <T>(work: Promise<T>) => Promise<T>
  /** A failure only the browser can see. */
  onClientError?: (message: string, viewId?: string) => void
  /** The diagram has been laid out and measured after opening. */
  onDiagramReady?: () => void
  /** Layout Rules dialog: the view's scopes changed. */
  onLayoutScopesChange?: (scopes: LayoutScope[]) => void
  /** Save the AutoLayout "Place by" choice with the view. */
  onAutoLayoutEdgeKindsChange?: (kinds: LayoutEdgeKinds) => void
  /** Sequence diagrams: save the lifeline order / widths with the view (null resets). */
  onSequenceLayoutChange?: (layout: SequenceLayout | null) => void
  /** Realization matrix: the rows / columns choice changed (saved with the view). */
  onRealizationMatrixChange?: (layout: RealizationMatrixLayout) => void
  /** useCaseRealization: save the lane mode / order / widths with the view (null resets). */
  onUseCaseRealizationLayoutChange?: (layout: UseCaseRealizationLayout | null) => void
  onPortMoved: (portId: string, side: PortSide, offset: number) => void
  /** Batch port placement persist (port defaults). Prefer over onNodesMoved for ports. */
  onPortsMoved?: (
    moves: { portId: string; side: PortSide; offset: number }[],
  ) => void
  onRelationEndMoved?: (
    artifactId: string,
    end: 'source' | 'target',
    side: PortSide,
    offset: number,
    companion?: { side: PortSide; offset: number },
  ) => void
  onConnectPorts: (sourcePortId: string, targetPortId: string) => void
  onWaypointsMoved: (
    connectionId: string,
    waypoints: { x: number; y: number; locked?: boolean }[],
  ) => void
  onLabelOffsetMoved: (
    connectionId: string,
    offset: { x: number; y: number },
  ) => void
  /** Bump `seq` to trigger obstacle-aware reroute for one connection (Autoroute). */
  autorouteRequest?: { connectionId: string; seq: number } | null
  /**
   * Bump `seq` to put a saved geometry patch (Details Size / Position) on the
   * canvas at once, without rebuilding the diagram.
   */
  geometryRequest?: {
    nodes: Record<string, Partial<VisualizationNode>>
    seq: number
  } | null
  /** Read-only rendering for print output. */
  printMode?: boolean
  onPrintReady?: () => void
}

export function DiagramCanvas({
  view,
  diagramEpoch,
  canvasApiRef,
  trackLayoutWrite,
  onClientError,
  onDiagramReady,
  viewMode = 'light',
  showAttributes = false,
  structureNotation = 'sysmlv2',
  nestedPortReveal = 'hover',
  requirementDisplay,
  modelSemantic,
  sheet,
  selectedConnectionColor = '#2563eb',
  selectedConnectionLinewidthFactor = 3,
  connectionSeparation = EDGE_LABEL_TEXT_HEIGHT_PX,
  showJumpers = true,
  includeBindingsInRouting = true,
  selectedIds = [],
  formatPaintMode = false,
  onSelectArtifact,
  onSelectionFromFlow,
  onOpenView,
  onBackView,
  onNodeDoubleClick,
  onEdgeDoubleClick,
  onNodesMoved,
  onLayoutScopesChange,
  onAutoLayoutEdgeKindsChange,
  onSequenceLayoutChange,
  onRealizationMatrixChange,
  onUseCaseRealizationLayoutChange,
  onPortMoved,
  onPortsMoved,
  onRelationEndMoved,
  onConnectPorts,
  onWaypointsMoved,
  onLabelOffsetMoved,
  autorouteRequest,
  geometryRequest,
  printMode = false,
  onPrintReady,
}: Props) {
  const [nodes, setNodes] = useState<Node[]>([])
  const [edges, setEdges] = useState<Edge[]>([])
  // Option held: move ports, edit relation ends, show connection handles.
  const portMoveMode = useOptionKeyHeld()
  const [shiftHeld, setShiftHeld] = useState(false)
  const suppressPortMarqueePaneClickRef = useRef(false)
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set())
  const [reqTableMode, setReqTableMode] = useState<'flat' | 'hierarchical'>(
    'hierarchical',
  )
  const [layoutEpoch, setLayoutEpoch] = useState(0)
  const [flowDir, setFlowDir] = useState<RedrawDirection>('LR')
  const [layoutWizardOpen, setLayoutWizardOpen] = useState(false)
  /** Temporarily force light styling while exporting an image to the clipboard. */
  const [captureLight, setCaptureLight] = useState(false)
  const [copyState, setCopyState] = useState<'idle' | 'busy' | 'ok' | 'err'>('idle')
  const [historyTick, setHistoryTick] = useState(0)
  const [selectedPortIds, setSelectedPortIds] = useState<string[]>([])
  const [autoLayoutOpen, setAutoLayoutOpen] = useState(false)
  const [autoLayoutBusy, setAutoLayoutBusy] = useState(false)
  const [autoLayoutDirectives, setAutoLayoutDirectives] =
    useState<AutoLayoutDirectives>(DEFAULT_AUTO_LAYOUT_DIRECTIVES)
  const onAutoLayoutEdgeKindsChangeRef = useRef(onAutoLayoutEdgeKindsChange)
  onAutoLayoutEdgeKindsChangeRef.current = onAutoLayoutEdgeKindsChange
  const [routeNotice, setRouteNotice] = useState<string | null>(null)
  const pendingCopyRef = useRef(false)
  const sheetHostRef = useRef<HTMLDivElement>(null)
  const viewportApiRef = useRef<{
    getViewport: () => { x: number; y: number; zoom: number }
  } | null>(null)
  const viewKeyRef = useRef<string | null>(null)
  /**
   * Undo/redo changed these attachments in the saved layout; the next rebuild
   * takes them from the layout instead of keeping what is on screen.
   */
  const restoredAttachmentRef = useRef<{ edges: Set<string>; nodes: Set<string> }>({
    edges: new Set(),
    nodes: new Set(),
  })
  const viewRef = useRef(view)
  const edgesRef = useRef<Edge[]>([])
  const nodesRef = useRef<Node[]>([])
  const vizHistoryRef = useRef(new VizHistory())
  const showJumpersRef = useRef(showJumpers)
  const includeBindingsRef = useRef(includeBindingsInRouting)
  // Dialog start values: the view's saved "Place by" choice, else a default
  // from the diagram's edges. Recomputed when the dialog opens, then stable so
  // the dialog keeps the user's edits while open.
  const autoLayoutDialogInitial = useMemo<AutoLayoutDirectives>(
    () => ({
      ...autoLayoutDirectives,
      edgeKinds: resolveLayoutEdgeKinds(
        view?.autoLayoutEdgeKinds,
        edgesRef.current,
        includeBindingsInRouting,
      ),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- edges read on open
    [autoLayoutOpen, autoLayoutDirectives, view?.autoLayoutEdgeKinds, includeBindingsInRouting],
  )
  /** Viewport per view, kept in memory for the session only. */
  const viewportCache = useRef(new Map<string, { x: number; y: number; zoom: number }>())
  viewRef.current = view
  edgesRef.current = edges
  nodesRef.current = nodes
  const displayedRoutes = useRef<DisplayedRoutes>(new Map())

  useEffect(() => {
    if (!canvasApiRef) return
    canvasApiRef.current = {
      getSnapshot: () => {
        const current = viewRef.current
        if (!current) return null
        return buildViewSnapshot(
          nodesRef.current,
          edgesRef.current,
          current.visualization,
          displayedRoutes.current,
        )
      },
      isAutoRoutePending: () => pendingAutoRouteRef.current !== null,
    }
    return () => {
      canvasApiRef.current = null
    }
  }, [canvasApiRef])
  showJumpersRef.current = showJumpers
  includeBindingsRef.current = includeBindingsInRouting
  const onOpenViewRef = useRef(onOpenView)
  const onPortMovedRef = useRef(onPortMoved)
  const onPortsMovedRef = useRef(onPortsMoved)
  const onRelationEndMovedRef = useRef(onRelationEndMoved)
  const onConnectPortsRef = useRef(onConnectPorts)
  const onWaypointsMovedRef = useRef(onWaypointsMoved)
  const onLabelOffsetMovedRef = useRef(onLabelOffsetMoved)
  const onNodesMovedRef = useRef(onNodesMoved)
  const onSelectArtifactRef = useRef(onSelectArtifact)
  const onSelectionFromFlowRef = useRef(onSelectionFromFlow)
  const selectedIdsRef = useRef(selectedIds)
  const handleAnchorDragRef = useRef<
    (
      nodeId: string,
      anchorId: string,
      side: PortSide,
      offset: number,
      persist: boolean,
    ) => void
  >(() => {})
  const handleAddAnchorRef = useRef<
    (nodeId: string, side: PortSide, offset: number) => void
  >(() => {})
  const redrawConnectionsRef = useRef<
    (
      overrideNodes?: Node[],
      overrideEdges?: Edge[],
      opts?: { includeBindings?: boolean },
    ) => void
  >(() => {})
  const applyRedrawConnectionsRef = useRef<
    (
      overrideNodes?: Node[],
      overrideEdges?: Edge[],
      opts?: { includeBindings?: boolean },
    ) => void
  >(() => {})
  const handlePortMovedRef = useRef<
    (portId: string, side: PortSide, offset: number) => void
  >(() => {})
  const handlePortsMovedRef = useRef<(moves: PortMove[]) => void>(() => {})
  const handlePortLabelMovedRef = useRef<
    (portId: string, offset: PortLabelOffset | null) => void
  >(() => {})
  const handlePortSelectRef = useRef<(portId: string) => void>(() => {})
  const handleRelationEndDragRef = useRef<
    (
      artifactId: string,
      end: 'source' | 'target',
      side: PortSide,
      offset: number,
      persist?: boolean,
    ) => void
  >(() => {})
  const trackLayoutWriteRef = useRef<<T>(work: Promise<T>) => Promise<T>>(
    (work) => work,
  )
  const onClientErrorRef = useRef<Props['onClientError']>(undefined)
  const lastAutorouteSeqRef = useRef(0)
  /** Structure graph awaiting one-shot obstacle routing after view open. */
  const pendingAutoRouteRef = useRef<{
    nodes: Node[]
    edges: Edge[]
    viewKey: string
  } | null>(null)
  onOpenViewRef.current = onOpenView
  onPortMovedRef.current = onPortMoved
  onPortsMovedRef.current = onPortsMoved
  onRelationEndMovedRef.current = onRelationEndMoved
  onConnectPortsRef.current = onConnectPorts
  onWaypointsMovedRef.current = onWaypointsMoved
  onLabelOffsetMovedRef.current = onLabelOffsetMoved
  onNodesMovedRef.current = (patch, edgePatch, viewId) =>
    onNodesMoved(
      modeRef.current === 'actionFlow'
        ? completeFlowLayoutPatch(patch, nodesRef.current, viewRef.current?.hasViewLayout === true)
        : patch,
      edgePatch,
      viewId,
    )
  const onSequenceLayoutChangeRef = useRef(onSequenceLayoutChange)
  onSequenceLayoutChangeRef.current = onSequenceLayoutChange
  const onUseCaseRealizationLayoutChangeRef = useRef(onUseCaseRealizationLayoutChange)
  onUseCaseRealizationLayoutChangeRef.current = onUseCaseRealizationLayoutChange
  /** Start of a lane drag: where its nodes were, to move them along. */
  const laneDragRef = useRef<{ laneId: string; x: number; members: Map<string, number> } | null>(null)
  // Lifeline order / widths currently on the canvas (saved with the view).
  const sequenceLayoutRef = useRef<SequenceLayout | null>(null)
  trackLayoutWriteRef.current = trackLayoutWrite ?? ((work) => work)
  onClientErrorRef.current = onClientError
  onSelectArtifactRef.current = onSelectArtifact
  onSelectionFromFlowRef.current = onSelectionFromFlow
  selectedIdsRef.current = selectedIds

  type BoundaryDragSnapshot = {
    nodeId: string
    originX: number
    originY: number
    edges: Record<string, { waypoints: Pt[]; parentBounds?: FlowBounds }>
  }
  const boundaryDragRef = useRef<BoundaryDragSnapshot | null>(null)

  const mode: DiagramMode = view?.diagramMode || 'structure'
  const modeRef = useRef(mode)
  modeRef.current = mode
  const isStructure = mode === 'whitebox' || mode === 'structure'
  const syncRelationGeometry = isStructure || mode === 'useCase'
  const renderViewMode: ViewMode = captureLight ? 'light' : viewMode

  useEffect(() => {
    if (!printMode || !onPrintReady || !view?.modeError) return
    const id = requestAnimationFrame(() => onPrintReady())
    return () => cancelAnimationFrame(id)
  }, [printMode, onPrintReady, view?.modeError])

  useEffect(() => {
    setCollapsedIds(new Set())
  }, [view?.view.id])

  useEffect(() => {
    const isShift = (e: KeyboardEvent) =>
      e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight'

    const onKeyDown = (e: KeyboardEvent) => {
      if (isShift(e)) setShiftHeld(true)
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (isShift(e)) setShiftHeld(false)
    }
    const clear = () => {
      setShiftHeld(false)
      // Abort a stuck Option-drag if the window loses focus (Alt menu, etc.).
      document.body.classList.remove('port-dragging')
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', clear)
    }
  }, [])

  const edgeSig = view
    ? Object.entries(view.visualization.edges)
        .map(([id, e]) => {
          const st = e.style ? JSON.stringify(e.style) : ''
          const att = `${e.sourceSide || ''}:${e.sourceOffset ?? ''}:${e.targetSide || ''}:${e.targetOffset ?? ''}`
          // Omit routing, waypoints and labelOffset — synced without rebuilding graph.
          return `${id}:st${st}:att${att}`
        })
        .sort()
        .join('|')
    : ''

  const routingSig = view
    ? Object.entries(view.visualization.edges)
        .map(([id, e]) => `${id}:${e.routing || 'angular'}`)
        .sort()
        .join('|')
    : ''

  const waypointSig = view
    ? Object.entries(view.visualization.edges)
        .map(([id, e]) => {
          const lo = e.labelOffset || { x: 0, y: 0 }
          return `${id}:${(e.waypoints || [])
            .map((w) => `${w.x},${w.y},${w.locked ? 1 : 0}`)
            .join(';')}:lo${lo.x},${lo.y}`
        })
        .sort()
        .join('|')
    : ''

  const nodeStyleSig = view
    ? Object.entries(view.visualization.nodes)
        .map(([id, n]) => `${id}:${n.style ? JSON.stringify(n.style) : ''}`)
        .sort()
        .join('|')
    : ''

  const portLabelSig = view
    ? Object.entries(view.visualization.nodes)
        .filter(([, n]) => n.labelOffset)
        .map(([id, n]) => `${id}:${n.labelOffset!.x},${n.labelOffset!.y}`)
        .sort()
        .join('|')
    : ''

  const lockSig = view
    ? [
        ...Object.entries(view.visualization.nodes).map(
          ([id, n]) => `n${id}:${n.editLocked ? 1 : 0}`,
        ),
        ...Object.entries(view.visualization.edges).map(
          ([id, e]) => `e${id}:${e.editLocked ? 1 : 0}`,
        ),
      ]
        .sort()
        .join('|')
    : ''

  const collapseSig = [...collapsedIds].sort().join(',')

  const filterSig = view?.viewFilters
    ? JSON.stringify(view.viewFilters)
    : ''

  // flowDir is applied by redraw / buildActionFlowGraph; omit from viewKey so
  // Redraw does not rebuild from stale visualization and wipe layout positions.
  const reqDisplaySig = requirementDisplay
    ? JSON.stringify(requirementDisplay)
    : ''
  const viewKey = view
    ? `${diagramEpoch}|${view.view.id}|${view.diagramMode ?? ''}|${showAttributes}|${renderViewMode}|${structureNotation}|${nestedPortReveal}|${reqDisplaySig}|${edgeSig}|${nodeStyleSig}|${collapseSig}|${selectedConnectionColor}|${selectedConnectionLinewidthFactor}|${filterSig}|${Object.keys(view.semantic).sort().join(',')}|${view.diagramMode === 'useCaseRealization' ? JSON.stringify(view.useCaseRealizationLayout ?? null) : ''}`
    : null

  const flowDirRef = useRef(flowDir)
  flowDirRef.current = flowDir

  useEffect(() => {
    if (!view) {
      setNodes([])
      setEdges([])
      viewKeyRef.current = null
      return
    }

    const stableOpen = (
      id: string,
      opts?: { ctrlKey?: boolean; metaKey?: boolean },
    ) => onOpenViewRef.current(id, opts)
    const stablePort = (portId: string, side: PortSide, offset: number) =>
      handlePortMovedRef.current(portId, side, offset)
    const stableWp = (id: string, wps: { x: number; y: number }[]) =>
      onWaypointsMovedRef.current(id, wps)
    const stableLabel = (id: string, offset: { x: number; y: number }) =>
      onLabelOffsetMovedRef.current(id, offset)
    // Used only as a build-time placeholder; edges remap to handleRelationEndDrag
    // so mid-drag updates stay local (persist=false) until pointer-up.
    const stableRelEnd = (
      artifactId: string,
      end: 'source' | 'target',
      side: PortSide,
      offset: number,
      persist = true,
    ) =>
      handleRelationEndDragRef.current(artifactId, end, side, offset, persist)
    const toggleCollapse = (id: string) => {
      setCollapsedIds((prev) => {
        const next = new Set(prev)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      })
    }

    let built: { nodes: Node[]; edges: Edge[] }
    const filteredView: ViewPayload = filterViewPayload(view, modelSemantic)
    switch (view.diagramMode) {
      case 'sequence':
        built = buildSequenceGraph(filteredView, renderViewMode, {
          selectedConnectionColor,
          selectedConnectionLinewidthFactor,
        })
        break
      case 'state':
        built = buildStateGraph(filteredView, renderViewMode, {
          selectedConnectionColor,
          selectedConnectionLinewidthFactor,
        })
        break
      case 'actionFlow':
        built = buildActionFlowGraph(filteredView, renderViewMode, flowDirRef.current, {
          selectedConnectionColor,
          selectedConnectionLinewidthFactor,
        })
        break
      case 'tree':
        built = buildTreeGraph(
          filteredView,
          renderViewMode,
          collapsedIds,
          toggleCollapse,
          {
            selectedConnectionColor,
            selectedConnectionLinewidthFactor,
          },
        )
        break
      case 'allocation':
        built = buildAllocationGraph({
          view: filteredView,
          viewMode: renderViewMode,
          showAttributes,
          portMoveMode,
          selectedConnectionColor: selectedConnectionColor || '#2563eb',
          selectedConnectionLinewidthFactor,
          onOpenView: stableOpen,
          onPortMoved: stablePort,
          onWaypointsChange: stableWp,
          onLabelOffsetChange: stableLabel,
          onSelectConnection: (id: string) => onSelectArtifactRef.current(id),
        })
        break
      case 'useCase':
        built = buildUseCaseGraph(
          filteredView,
          renderViewMode,
          {
            selectedConnectionColor,
            selectedConnectionLinewidthFactor,
          },
          requirementDisplay,
        )
        break
      case 'realizationChain':
        built = buildRealizationChain({
          view: filteredView,
          viewMode: renderViewMode,
          selectedConnectionColor,
          selectedConnectionLinewidthFactor,
        })
        break
      case 'useCaseRealization':
        built = buildUseCaseRealizationGraph({
          view: filteredView,
          viewMode: renderViewMode,
          selectedConnectionColor,
          selectedConnectionLinewidthFactor,
        })
        break
      case 'requirementTable':
      case 'realizationMatrix':
        built = { nodes: [], edges: [] }
        break
      default:
        built = buildStructureGraph({
          view: filteredView,
          onOpenView: stableOpen,
          onPortMoved: stablePort,
          portMoveMode,
          showAttributes,
          viewMode: renderViewMode,
          structureNotation,
          nestedPortReveal,
          selectedConnectionColor,
          selectedConnectionLinewidthFactor,
          onWaypointsChange: stableWp,
          onLabelOffsetChange: stableLabel,
          onSelectConnection: (id: string) => onSelectArtifactRef.current(id),
          onRelationEndMoved: stableRelEnd,
          requirementDisplay,
        })
    }
    const previousViewId = viewKeyRef.current?.split('|')[1]
    const geometry =
      previousViewId &&
      previousViewId === view.view.id &&
      nodesRef.current.length &&
      // Sequence lifelines and realization lanes are derived from order and widths, never kept.
      view.diagramMode !== 'sequence' &&
      view.diagramMode !== 'useCaseRealization'
        ? preserveExistingGeometry(
            built.nodes,
            built.edges,
            ...withoutRestoredAttachments(
              nodesRef.current,
              edgesRef.current,
              restoredAttachmentRef.current,
            ),
          )
        : { nodes: built.nodes, edges: built.edges }
    restoredAttachmentRef.current = { edges: new Set(), nodes: new Set() }
    setNodes(
      geometry.nodes.map((node) => ({
        ...node,
        // The lanes of a realization view move sideways; its steps never move.
        draggable:
          view.diagramMode === 'useCaseRealization'
            ? node.draggable
            : !portMoveMode && !isEditLocked(view.visualization.nodes[node.id]),
        data: {
          ...(node.data as PartNodeData),
          editLocked: isEditLocked(view.visualization.nodes[node.id]),
          portMoveMode,
          selectedPortIds,
          onOpenView: (id: string) => onOpenViewRef.current(id),
          onPortDrag: (portId: string, side: PortSide, offset: number) =>
            handlePortMovedRef.current(portId, side, offset),
          onPortsDrag: (moves: PortMove[]) =>
            handlePortsMovedRef.current(moves),
          onPortLabelDrag: (portId: string, offset: PortLabelOffset | null) =>
            handlePortLabelMovedRef.current(portId, offset),
          onPortSelect: (portId: string) => handlePortSelectRef.current(portId),
          onRelationEndDrag: (
            artifactId: string,
            end: 'source' | 'target',
            side: PortSide,
            offset: number,
            persist?: boolean,
          ) =>
            handleRelationEndDragRef.current(
              artifactId,
              end,
              side,
              offset,
              persist,
            ),
          onAnchorDrag: (
            anchorId: string,
            side: PortSide,
            offset: number,
            persist?: boolean,
          ) =>
            handleAnchorDragRef.current(
              node.id,
              anchorId,
              side,
              offset,
              !!persist,
            ),
          // Free-form anchors break exact N=relations on use-case diagrams.
          onAddAnchor:
            mode === 'useCase'
              ? undefined
              : (side: PortSide, offset: number) =>
                  handleAddAnchorRef.current(node.id, side, offset),
        },
      })),
    )
    setEdges(
      geometry.edges.map((edge) => ({
        ...edge,
        interactionWidth: 24,
        data: {
          ...(edge.data as object),
          altHeld: portMoveMode,
          editLocked: isEditLocked(view.visualization.edges[edge.id]),
          selectedColor: selectedConnectionColor,
          selectedFactor: selectedConnectionLinewidthFactor,
          onSelect: (artifactId: string) => onSelectArtifactRef.current(artifactId),
          onWaypointsChange: (id: string, wps: { x: number; y: number }[]) =>
            onWaypointsMovedRef.current(id, wps),
          onLabelOffsetChange: (id: string, offset: { x: number; y: number }) =>
            onLabelOffsetMovedRef.current(id, offset),
          onRelationEndMoved: (
            artifactId: string,
            end: 'source' | 'target',
            side: PortSide,
            offset: number,
            persist = true,
          ) =>
            handleRelationEndDragRef.current(
              artifactId,
              end,
              side,
              offset,
              persist,
            ),
        },
      })),
    )
    const isStructureMode =
      view.diagramMode === 'whitebox' ||
      view.diagramMode === 'structure' ||
      !view.diagramMode
    // One-shot route only when switching to a different view id, not on
    // style/routing/label/attribute toggles that also change viewKey.
    const prevKey = viewKeyRef.current
    const prevViewId = prevKey?.split('|')[1]
    const nextViewId = view.view.id
    if (
      isStructureMode &&
      viewKey &&
      prevViewId !== nextViewId &&
      !printMode &&
      !viewHasSavedConnectionLayout(view.visualization.edges)
    ) {
      pendingAutoRouteRef.current = {
        nodes: built.nodes,
        edges: built.edges,
        viewKey,
      }
    }
    viewKeyRef.current = viewKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey, showAttributes, renderViewMode, nestedPortReveal])

  const onCopyImage = useCallback(() => {
    if (printMode || pendingCopyRef.current || copyState === 'busy') return
    pendingCopyRef.current = true
    setCopyState('busy')
    setCaptureLight(true)
  }, [printMode, copyState])

  useEffect(() => {
    if (!captureLight || !pendingCopyRef.current) return
    let cancelled = false
    const run = async () => {
      try {
        // Allow graph rebuild + paint with light styles before rasterizing.
        await waitFrames(4)
        await new Promise((r) => setTimeout(r, 60))
        if (cancelled) return
        const host = sheetHostRef.current
        const flow = host?.querySelector('.react-flow') as HTMLElement | null
        if (!flow) throw new Error('Diagram not ready')
        const blob = await diagramElementToPngBlob(flow)
        if (cancelled) return
        await writeImageBlobToClipboard(blob)
        if (cancelled) return
        setCopyState('ok')
        window.setTimeout(() => {
          setCopyState((s) => (s === 'ok' ? 'idle' : s))
        }, 2000)
      } catch (err) {
        console.error(err)
        if (!cancelled) {
          setCopyState('err')
          window.setTimeout(() => {
            setCopyState((s) => (s === 'err' ? 'idle' : s))
          }, 3000)
        }
      } finally {
        if (!cancelled) {
          pendingCopyRef.current = false
          setCaptureLight(false)
        }
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [captureLight, viewKey, nodes, edges])

  // Sync routing into edges without resetting part/port layout.
  useEffect(() => {
    const v = viewRef.current
    if (!v || !syncRelationGeometry) return
    setEdges((current) =>
      current.map((edge) => {
        const viz = v.visualization.edges[edge.id]
        if (!viz) return edge
        const data = (edge.data || {}) as SysmlEdgeData
        // Prefer explicit viz routing; otherwise keep the live edge routing
        // (synthetic/deps default to direct — never promote missing → angular).
        const routing = viz.routing ?? data.routing ?? 'direct'
        if ((data.routing || 'direct') === routing) return edge
        return {
          ...edge,
          data: {
            ...data,
            routing,
          } satisfies SysmlEdgeData,
        }
      }),
    )
  }, [routingSig, syncRelationGeometry])

  // App selection (line click, name click, tree) drives the thick highlight.
  // While Option is held, the selected edge also stacks above other edges.
  useEffect(() => {
    const wanted = new Set(selectedIds)
    setNodes((current) => {
      let changed = false
      const byElement = modeRef.current === 'useCaseRealization'
      const next = current.map((item) => {
        // Realization nodes (lanes, steps drawn twice) stand for an element of their own.
        const element = byElement ? (item.data as { artifactId?: string }).artifactId : undefined
        const selected = wanted.has(item.id) || (element !== undefined && wanted.has(element))
        if (!!item.selected === selected) return item
        changed = true
        return { ...item, selected }
      })
      return changed ? next : current
    })
    setEdges((current) => {
      let changed = false
      const next = current.map((item) => {
        const selected = wanted.has(item.id)
        const zIndex = edgeStackZIndex(portMoveMode, selected)
        if (!!item.selected === selected && item.zIndex === zIndex) return item
        changed = true
        return { ...item, selected, zIndex }
      })
      return changed ? next : current
    })
  }, [selectedIds, portMoveMode])

  // Sync port name places without rebuilding the graph, which undo relies on.
  useEffect(() => {
    const v = viewRef.current
    if (!v) return
    setNodes((current) => syncPortLabelOffsets(current, v.visualization.nodes))
  }, [portLabelSig])

  // Sync waypoints into edges without resetting part/port layout.
  useEffect(() => {
    const v = viewRef.current
    if (!v || !syncRelationGeometry) return
    setEdges((current) =>
      current.map((edge) => {
        const viz = v.visualization.edges[edge.id]
        if (!viz) return edge
        const data = (edge.data || {}) as SysmlEdgeData
        return {
          ...edge,
          data: {
            ...data,
            routing: viz.routing || data.routing,
            waypoints: viz.waypoints || [],
            labelOffset: viz.labelOffset ?? data.labelOffset,
          } satisfies SysmlEdgeData,
        }
      }),
    )
  }, [waypointSig, syncRelationGeometry])

  useEffect(() => {
    if (!syncRelationGeometry) return
    const v = viewRef.current
    setNodes((current) => {
      if (!current.length || !v) return current
      return current.map((node) => ({
        ...node,
        draggable: !portMoveMode && !isEditLocked(v.visualization.nodes[node.id]),
        data: {
          ...(node.data as PartNodeData),
          editLocked: isEditLocked(v.visualization.nodes[node.id]),
          portMoveMode,
          selectedPortIds,
          onOpenView: (id: string) => onOpenViewRef.current(id),
          onPortDrag: (portId: string, side: PortSide, offset: number) =>
            handlePortMovedRef.current(portId, side, offset),
          onPortsDrag: (moves: PortMove[]) =>
            handlePortsMovedRef.current(moves),
          onPortLabelDrag: (portId: string, offset: PortLabelOffset | null) =>
            handlePortLabelMovedRef.current(portId, offset),
          onPortSelect: (portId: string) => handlePortSelectRef.current(portId),
          onRelationEndDrag: (
            artifactId: string,
            end: 'source' | 'target',
            side: PortSide,
            offset: number,
            persist?: boolean,
          ) =>
            handleRelationEndDragRef.current(
              artifactId,
              end,
              side,
              offset,
              persist,
            ),
        },
      }))
    })
    setEdges((current) =>
      current.map((edge) => ({
        ...edge,
        zIndex: edgeStackZIndex(portMoveMode, !!edge.selected),
        data: {
          ...(edge.data as object),
          altHeld: portMoveMode,
          editLocked: isEditLocked(v?.visualization.edges[edge.id]),
          selectedColor: selectedConnectionColor,
          selectedFactor: selectedConnectionLinewidthFactor,
          onSelect: (artifactId: string) => onSelectArtifactRef.current(artifactId),
          onWaypointsChange: (id: string, wps: { x: number; y: number }[]) =>
            onWaypointsMovedRef.current(id, wps),
          onLabelOffsetChange: (id: string, offset: { x: number; y: number }) =>
            onLabelOffsetMovedRef.current(id, offset),
          onRelationEndMoved: (
            artifactId: string,
            end: 'source' | 'target',
            side: PortSide,
            offset: number,
            persist = true,
          ) =>
            handleRelationEndDragRef.current(
              artifactId,
              end,
              side,
              offset,
              persist,
            ),
        },
      })),
    )
  }, [portMoveMode, syncRelationGeometry, lockSig, selectedPortIds])

  /**
   * Everything attached to what moved needs a new route, or the line only
   * follows on screen and jumps back on reload.
   */
  const rerouteAfterMove = useCallback(
    (moved: Node[], alreadyTranslated: ReadonlySet<string> = new Set()) => {
      const liveNodes = mergeMovedNodes(nodesRef.current, moved)
      if (!isStructure) return liveNodes
      const movedIds = withDescendants(
        liveNodes,
        moved.map((n) => n.id),
      )
      const connected = edgesRef.current.filter(
        (e) =>
          !alreadyTranslated.has(e.id) &&
          (movedIds.has(e.source) || movedIds.has(e.target)),
      )
      if (connected.length) {
        queueMicrotask(() =>
          redrawConnectionsRef.current(liveNodes, connected, {
            includeBindings: true,
          }),
        )
      }
      return liveNodes
    },
    [isStructure],
  )

  useEffect(() => {
    sequenceLayoutRef.current = view?.sequenceLayout ?? null
  }, [view?.view.id, view?.sequenceLayout])

  /** Re-pack the lifelines with `layout`, show it and save it (null resets). */
  const applySequenceLayout = useCallback((layout: SequenceLayout | null) => {
    sequenceLayoutRef.current = layout
    const { nodes: next } = relayoutSequenceNodes(
      nodesRef.current,
      edgesRef.current,
      layout,
    )
    nodesRef.current = next
    setNodes(next)
    onSequenceLayoutChangeRef.current?.(layout)
  }, [])

  const onNodesChange: OnNodesChange = useCallback(
    (rawChanges: NodeChange[]) => {
      let changes = rawChanges
      let sequenceResizeEnds: Extract<NodeChange, { type: 'dimensions' }>[] = []
      let laneResizeEnds: Extract<NodeChange, { type: 'dimensions' }>[] = []
      if (mode === 'useCaseRealization') {
        // Lanes only move sideways; a lane resize ends in a saved width.
        changes = rawChanges.map((c) => {
          if (c.type !== 'position' || !c.position) return c
          const y = nodesRef.current.find((n) => n.id === c.id)?.position.y ?? c.position.y
          return { ...c, position: { x: c.position.x, y } }
        })
        laneResizeEnds = changes.filter(
          (c): c is Extract<NodeChange, { type: 'dimensions' }> =>
            c.type === 'dimensions' && c.resizing === false && !!c.dimensions,
        )
      }
      if (mode === 'sequence') {
        // Lifelines sit on one line: only horizontal moves are allowed.
        changes = rawChanges.map((c) =>
          c.type === 'position' && c.position
            ? { ...c, position: { x: c.position.x, y: LIFELINE_TOP } }
            : c,
        )
        sequenceResizeEnds = changes.filter(
          (c): c is Extract<NodeChange, { type: 'dimensions' }> =>
            c.type === 'dimensions' && c.resizing === false && !!c.dimensions,
        )
      }
      setNodes((nds) => {
        const applied = applyNodeChanges(changes, nds)
        const next = applyDimensionChangesToStyle(applied, changes)
        const boundaryResized = changes.some((c) => {
          if (c.type !== 'dimensions' || !c.dimensions) return false
          const node = next.find((n) => n.id === c.id)
          return !!(node?.data as PartNodeData | undefined)?.isBoundary
        })
        if (boundaryResized) {
          setEdges((current) => syncInternalEdgeBounds(next, current))
        }
        return next
      })

      if (mode === 'useCaseRealization') {
        let layout = viewRef.current?.useCaseRealizationLayout ?? null
        for (const c of laneResizeEnds) {
          const data = nodesRef.current.find((n) => n.id === c.id)?.data as
            | { laneId?: string; minWidth?: number }
            | undefined
          if (!data?.laneId) continue
          layout = layoutAfterResize(layout, data.laneId, c.dimensions!.width, data.minWidth ?? 0)
        }
        if (laneResizeEnds.length) onUseCaseRealizationLayoutChangeRef.current?.(layout)
        return
      }

      if (mode === 'sequence') {
        // Width is saved as part of the view's sequence layout, never as
        // lifeline geometry; the lifelines are re-packed around it.
        if (sequenceResizeEnds.length) {
          const widths = { ...(sequenceLayoutRef.current?.widths ?? {}) }
          for (const c of sequenceResizeEnds) {
            const label = (
              nodesRef.current.find((n) => n.id === c.id)?.data as
                | { label?: string }
                | undefined
            )?.label
            if (label === undefined) continue
            widths[c.id] = Math.max(
              minLifelineWidth(label),
              Math.round(c.dimensions!.width),
            )
          }
          applySequenceLayout({ ...(sequenceLayoutRef.current ?? {}), widths })
        }
        return
      }

      const resized = changes.filter(
        (c): c is Extract<NodeChange, { type: 'dimensions' }> =>
          c.type === 'dimensions' && c.resizing === false && !!c.dimensions,
      )
      if (!resized.length) return

      const live = applyDimensionChangesToStyle(
        applyNodeChanges(changes, nodesRef.current),
        changes,
      )
      const patch = buildResizeEndPatch(
        resized.map((c) => ({
          id: c.id,
          width: c.dimensions!.width,
          height: c.dimensions!.height,
        })),
        live,
      )
      onNodesMoved(patch)
      // Resizing moves the ports, so what is attached needs a new route too.
      rerouteAfterMove(live.filter((node) => patch[node.id]))
    },
    [mode, onNodesMoved, rerouteAfterMove, applySequenceLayout],
  )

  const applyBoundaryEdgeDelta = useCallback((dx: number, dy: number) => {
    const snap = boundaryDragRef.current
    if (!snap) return
    setEdges((current) =>
      current.map((edge) => {
        const base = snap.edges[edge.id]
        if (!base) return edge
        const data = edge.data as SysmlEdgeData
        return {
          ...edge,
          data: {
            ...data,
            waypoints: translatePoints(base.waypoints, dx, dy),
            parentBounds: base.parentBounds
              ? translateFlowBounds(base.parentBounds, dx, dy)
              : data.parentBounds,
          } satisfies SysmlEdgeData,
        }
      }),
    )
  }, [])

  useEffect(() => {
    if (printMode) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const onKeyUp = (event: KeyboardEvent) => {
      if (!ARROW_KEYS.has(event.key)) return
      if (modeRef.current === 'sequence' || modeRef.current === 'useCaseRealization') return
      if (!(event.target as Element | null)?.closest?.('.react-flow')) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        const moved = nodesRef.current.filter((node) => node.selected)
        if (!moved.length) return
        onNodesMovedRef.current(buildDragStopPatch(moved))
        rerouteAfterMove(moved)
      }, ARROW_MOVE_PERSIST_MS)
    }
    window.addEventListener('keyup', onKeyUp)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [printMode, rerouteAfterMove])

  const onNodeDragStart: OnNodeDrag = useCallback((_event, node) => {
    if (modeRef.current === 'useCaseRealization') {
      // A lane takes its steps with it while it moves.
      const laneId = (node.data as { laneId?: string }).laneId
      laneDragRef.current =
        node.type === 'lane' && laneId
          ? {
              laneId,
              x: node.position.x,
              members: new Map(
                nodesRef.current
                  .filter((n) => n.type === 'action' && (n.data as { laneId?: string }).laneId === laneId)
                  .map((n) => [n.id, n.position.x]),
              ),
            }
          : null
      return
    }
    const data = node.data as PartNodeData
    if (!data?.isBoundary) {
      boundaryDragRef.current = null
      return
    }
    const v = viewRef.current
    const snapEdges: BoundaryDragSnapshot['edges'] = {}
    for (const edge of edgesRef.current) {
      const ed = edge.data as SysmlEdgeData
      if (!ed?.internal && !ed?.parentBounds) continue
      const persisted = v?.visualization.edges[edge.id]
      snapEdges[edge.id] = {
        waypoints: (ed.waypoints?.length
          ? ed.waypoints
          : persisted?.waypoints || []
        ).map((p) => ({ ...p })),
        parentBounds: ed.parentBounds ? { ...ed.parentBounds } : undefined,
      }
    }
    boundaryDragRef.current = {
      nodeId: node.id,
      originX: node.position.x,
      originY: node.position.y,
      edges: snapEdges,
    }
  }, [])

  const onNodeDrag: OnNodeDrag = useCallback(
    (_event, node) => {
      const lane = laneDragRef.current
      if (lane) {
        const dx = node.position.x - lane.x
        setNodes((ns) =>
          ns.map((n) => {
            const x = lane.members.get(n.id)
            return x === undefined ? n : { ...n, position: { x: x + dx, y: n.position.y } }
          }),
        )
        return
      }
      const snap = boundaryDragRef.current
      if (!snap || snap.nodeId !== node.id) return
      applyBoundaryEdgeDelta(
        node.position.x - snap.originX,
        node.position.y - snap.originY,
      )
    },
    [applyBoundaryEdgeDelta],
  )

  const onNodeDragStop: OnNodeDrag = useCallback(
    (_event, node, draggedNodes) => {
      if (mode === 'useCaseRealization') {
        const start = laneDragRef.current
        laneDragRef.current = null
        const current = viewRef.current
        if (!start || !current) return
        // The drop only decides the order; x is derived from it. Put the lane back first,
        // so that an unchanged order leaves the diagram as it was.
        const lanes = nodesRef.current.filter((n) => n.type === 'lane')
        const xBefore = (n: Node) => (n.id === node.id ? start.x : n.position.x)
        const centre = (n: Node, x: number) => x + (nodeExtentSize(n).width ?? 0) / 2
        const order = [...lanes]
          .sort((a, b) => xBefore(a) - xBefore(b))
          .map((n) => (n.data as { laneId: string }).laneId)
        const centres = Object.fromEntries(
          lanes
            .filter((n) => n.id !== node.id)
            .map((n) => [(n.data as { laneId: string }).laneId, centre(n, n.position.x)]),
        )
        const dropped = nodesRef.current.find((n) => n.id === node.id) ?? node
        const layout = current.useCaseRealizationLayout ?? null
        const next = layoutAfterDrop(
          layout,
          layout?.lanes ?? 'whitebox',
          order,
          start.laneId,
          centre(dropped, dropped.position.x),
          centres,
        )
        setNodes((ns) =>
          ns.map((n) => {
            if (n.id === node.id) return { ...n, position: { x: start.x, y: n.position.y } }
            const x = start.members.get(n.id)
            return x === undefined ? n : { ...n, position: { x, y: n.position.y } }
          }),
        )
        // Dropped where it was: nothing to save.
        if (next) onUseCaseRealizationLayoutChangeRef.current?.(next)
        return
      }
      if (mode === 'sequence') {
        // The drop position only decides the order; x is derived from it.
        const lifelines = nodesRef.current.filter((n) => n.type === 'lifeline')
        const centreOf = (n: Node) =>
          n.position.x + (nodeExtentSize(n).width ?? 0) / 2
        const current = layoutSequence(
          lifelines.map((n) => ({
            id: n.id,
            name: (n.data as { label: string }).label,
          })),
          edgesRef.current.map((e) => ({
            sourceId: e.source,
            targetId: e.target,
            label: String((e.data as { label?: string } | undefined)?.label ?? ''),
          })),
          sequenceLayoutRef.current,
        ).order
        const centres = Object.fromEntries(
          lifelines.filter((n) => n.id !== node.id).map((n) => [n.id, centreOf(n)]),
        )
        const dropped = nodesRef.current.find((n) => n.id === node.id) ?? node
        const order = orderAfterDrop(current, node.id, centreOf(dropped), centres)
        applySequenceLayout({ ...(sequenceLayoutRef.current ?? {}), order })
        return
      }
      const dragged = draggedNodes.length ? draggedNodes : [node]
      const patch = buildDragStopPatch(dragged)

      let edgePatch: Record<string, Partial<VisualizationEdge>> | undefined
      const snap = boundaryDragRef.current
      const data = node.data as PartNodeData | undefined
      const translated = new Set<string>()
      if (snap && snap.nodeId === node.id) {
        const dx = node.position.x - snap.originX
        const dy = node.position.y - snap.originY
        applyBoundaryEdgeDelta(dx, dy)
        if (dx !== 0 || dy !== 0) {
          edgePatch = {}
          for (const [id, base] of Object.entries(snap.edges)) {
            translated.add(id)
            if (!base.waypoints.length) continue
            edgePatch[id] = {
              artifactId: id,
              waypoints: translatePoints(base.waypoints, dx, dy),
            }
          }
          if (!Object.keys(edgePatch).length) edgePatch = undefined
        }
        boundaryDragRef.current = null
      }
      const liveNodes = rerouteAfterMove(dragged, translated)
      if (isStructure && data && !data.isBoundary) {
        setEdges((current) => {
          const oriented = orientRelationBoundaryHandles(current, liveNodes)
          setNodes((ns) => applyRelationHandlesToNodes(ns, oriented))
          return oriented
        })
      }

      onNodesMovedRef.current(patch, edgePatch)
    },
    [applyBoundaryEdgeDelta, isStructure, rerouteAfterMove, mode, applySequenceLayout],
  )

  const onConnect: OnConnect = useCallback(
    (connection: Connection) => {
      if (portMoveMode || !isStructure) return
      const sourcePort = portIdFromHandle(connection.sourceHandle)
      const targetPort = portIdFromHandle(connection.targetHandle)
      if (!sourcePort || !targetPort || sourcePort === targetPort) return
      onConnectPortsRef.current(sourcePort, targetPort)
    },
    [portMoveMode, isStructure],
  )

  const connectionLineType = useMemo(() => routingToConnectionLine('angular'), [])

  const applyRedraw = useCallback(
    (direction: RedrawDirection) => {
      if (mode === 'useCaseRealization') {
        // Forget the lane order and widths, but not the lane mode.
        const lanes = viewRef.current?.useCaseRealizationLayout?.lanes
        onUseCaseRealizationLayoutChangeRef.current?.(lanes ? { lanes } : null)
        setLayoutEpoch((n) => n + 1)
        return
      }
      if (mode === 'sequence') {
        // Default order and widths: forget what the user chose.
        applySequenceLayout(null)
        setLayoutEpoch((n) => n + 1)
        return
      }
      if (mode === 'realizationChain' && view) {
        // The columns are fixed: Redraw forgets the saved positions and lays them out again.
        const moved = redrawRealizationChain(
          {
            view: filterViewPayload(view, modelSemantic),
            viewMode: renderViewMode,
            selectedConnectionColor,
            selectedConnectionLinewidthFactor,
          },
          nodes,
        )
        setNodes(moved)
        const chainPatch: Record<string, Partial<VisualizationNode>> = {}
        for (const n of moved) {
          const { width, height } = nodeExtentSize(n)
          chainPatch[n.id] = { artifactId: n.id, x: n.position.x, y: n.position.y, width, height }
        }
        onNodesMovedRef.current(chainPatch)
        setLayoutEpoch((n) => n + 1)
        return
      }
      setFlowDir(direction)
      if (mode === 'actionFlow') {
        // Loops get their own layers and a corridor; the other modes keep the
        // dependency layers.
        const redrawn = redrawActionFlow(nodes, edges, direction, view?.visualization.edges)
        setNodes(redrawn.nodes)
        setEdges(redrawn.edges)
        // The sides saved by Redraw: Connections are cleared with the old layout.
        onNodesMovedRef.current(redrawn.nodePatch, redrawn.edgePatch)
        setLayoutEpoch((n) => n + 1)
        return
      }
      const { positions } = layoutByDependency(nodes, edges, direction)
      const nextNodes = nodes.map((n) => {
        const p = positions[n.id]
        const data = { ...(n.data as object), flowDir: direction }
        if (!p) return { ...n, data }
        return { ...n, position: { x: p.x, y: p.y }, data }
      })
      const nextEdges =
        mode === 'whitebox' || mode === 'structure'
          ? orientRelationBoundaryHandles(edges, nextNodes)
          : mode === 'useCase'
            ? edges
            : orientEdgeHandles(edges, direction, nextNodes)

      const nodesWithHandles =
        mode === 'whitebox' || mode === 'structure'
          ? applyRelationHandlesToNodes(nextNodes, nextEdges)
          : nextNodes

      setNodes(nodesWithHandles)
      setEdges(nextEdges)

      const patch: Record<string, Partial<VisualizationNode>> = {}
      for (const n of nextNodes) {
        const { width, height } = nodeExtentSize(n)
        patch[n.id] = {
          artifactId: n.id,
          x: n.position.x,
          y: n.position.y,
          width,
          height,
        }
      }
      onNodesMovedRef.current(patch)
      setLayoutEpoch((n) => n + 1)
    },
    [
      nodes,
      edges,
      mode,
      applySequenceLayout,
      view,
      modelSemantic,
      renderViewMode,
      selectedConnectionColor,
      selectedConnectionLinewidthFactor,
    ],
  )

  const currentViewBounds = useCallback(() => {
    const vp =
      viewportApiRef.current?.getViewport() ||
      (view ? viewportCache.current.get(view.view.id) : undefined)
    const host = sheetHostRef.current
    if (!vp || !host) return undefined
    const w = host.clientWidth || 0
    const h = host.clientHeight || 0
    if (w < 8 || h < 8) return undefined
    return flowViewportBounds(vp, w, h)
  }, [view])

  const applyRedrawConnections = useCallback(
    (
      overrideNodes?: Node[],
      overrideEdges?: Edge[],
      opts?: { includeBindings?: boolean },
    ) => {
      // Only re-route edges — never patch part/port positions or sizes.
      // Routes stay inside the current viewport; off-screen endpoints are skipped.
      const routeNodes = Array.isArray(overrideNodes) ? overrideNodes : nodes
      const contextEdges = edges
      const routeEdges = Array.isArray(overrideEdges) ? overrideEdges : contextEdges
      if (!routeNodes.length || !routeEdges.length) return
      const layoutOpts = {
        // Port-move callers pass includeBindings: true so attached binds follow
        // the port even when Settings excludes bindings from bulk Redraw.
        includeBindings:
          opts?.includeBindings ?? includeBindingsRef.current,
      }
      const angularContext = asAngularForLayout(contextEdges, layoutOpts)
      const angularRoute = asAngularForLayout(routeEdges, layoutOpts)
      const existing = angularContext.map((edge) => {
        const data = (edge.data || {}) as SysmlEdgeData
        return { id: edge.id, waypoints: data.waypoints || [] }
      })
      const singleId =
        angularRoute.length === 1 ? angularRoute[0]!.id : undefined
      const viewBounds = currentViewBounds()
      const routedViewId = viewRef.current?.view.id
      const reroute = planStructureRoutes({
        mode: singleId ? 'single' : 'full',
        edgeId: singleId,
        layoutNodes: false,
        nodes: routeNodes,
        edges: angularRoute,
        contextEdges: angularContext,
        existingRoutes: existing,
        portLayout: viewRef.current?.visualization.nodes,
        separation: connectionSeparation,
        computeJumpers: showJumpersRef.current,
        viewBounds,
      }).then((planned) => {
        if (viewRef.current?.view.id !== routedViewId) return
        const outside = planned.skipped.filter(
          (s) => s.reason === 'endpoint-outside-view',
        )
        const missing = planned.skipped.filter(
          (s) => s.reason === 'missing-endpoint',
        )
        if (outside.length || missing.length) {
          const parts: string[] = []
          if (outside.length) {
            parts.push(
              outside.length === 1
                ? 'One connection has ports outside the current view'
                : `${outside.length} connections have ports outside the current view`,
            )
          }
          if (missing.length) {
            parts.push(
              missing.length === 1
                ? 'One connection is missing a port on the diagram'
                : `${missing.length} connections are missing a port on the diagram`,
            )
          }
          setRouteNotice(
            `${parts.join('. ')}. Zoom out so both ends are visible, then try again.`,
          )
        } else {
          setRouteNotice(null)
        }
        const routed = planned.routes
        if (!routed.length) return
        const byId = new Map(routed.map((r) => [r.id, r]))
        const liveBounds = boundaryFlowBounds(routeNodes)
        setEdges((current) =>
          syncInternalEdgeBounds(
            routeNodes,
            current.map((edge) => {
              const r = byId.get(edge.id)
              if (!r) return edge
              const data = (edge.data || {}) as SysmlEdgeData
              return {
                ...edge,
                data: {
                  ...data,
                  routing: 'angular',
                  waypoints: r.waypoints,
                  jumps: r.jumps || [],
                  ...(liveBounds && (data.internal || data.parentBounds)
                    ? { parentBounds: liveBounds }
                    : {}),
                } satisfies SysmlEdgeData,
              }
            }),
          ),
        )
        const edgePatch: Record<string, Partial<VisualizationEdge>> = {}
        for (const r of routed) {
          edgePatch[r.id] = {
            artifactId: r.id,
            routing: 'angular',
            waypoints: r.waypoints,
          }
        }
        onNodesMovedRef.current({}, edgePatch, routedViewId)
      }).catch((error: unknown) => {
        onClientErrorRef.current?.(`Reroute failed: ${error}`, routedViewId)
      })
      void trackLayoutWriteRef.current(reroute)
    },
    [nodes, edges, connectionSeparation, currentViewBounds],
  )

  const pushVizHistory = useCallback(() => {
    const viz = viewRef.current?.visualization
    if (!viz) return
    vizHistoryRef.current.push({ nodes: viz.nodes, edges: viz.edges })
    setHistoryTick((n) => n + 1)
  }, [])

  /** Before a change of lines only: undo must not touch the positions (of a layout never saved). */
  const pushEdgeVizHistory = useCallback(() => {
    const viz = viewRef.current?.visualization
    if (!viz) return
    vizHistoryRef.current.push({ nodes: {}, edges: viz.edges })
    setHistoryTick((n) => n + 1)
  }, [])

  const applyRedrawFlowConnections = useCallback(() => {
    const redrawn = redrawFlowConnections(nodes, edges, {
      startId: flowStartId(nodes, edges),
      order: new Map(edges.map((e, i) => [e.id, i])),
    })
    if (!Object.keys(redrawn.edgePatch).length) return
    pushEdgeVizHistory()
    setEdges(redrawn.edges)
    onNodesMovedRef.current({}, redrawn.edgePatch)
  }, [nodes, edges, pushEdgeVizHistory])

  const restoreVizSnapshot = useCallback(
    (
      snap: {
        nodes: Record<string, VisualizationNode>
        edges: Record<string, VisualizationEdge>
      },
      current?: {
        nodes: Record<string, VisualizationNode>
        edges: Record<string, VisualizationEdge>
      },
    ) => {
      if (current) {
        const marked = restoredAttachmentRef.current
        for (const id of changedEdgeAttachments(snap.edges, current.edges)) {
          marked.edges.add(id)
        }
        for (const id of changedNodeAnchors(snap.nodes, current.nodes)) {
          marked.nodes.add(id)
        }
      }
      const nodePatch: Record<string, Partial<VisualizationNode>> = {}
      // A flow without a layout of its own shows the flow layout; the positions
      // of the snapshot are the project defaults and must not become its layout.
      const unsavedFlow = modeRef.current === 'actionFlow' && viewRef.current?.hasViewLayout !== true
      for (const [id, node] of Object.entries(unsavedFlow ? {} : snap.nodes)) {
        // A name at its default place has no saved offset, so undo must clear it.
        // Same for boundary anchors a relation redraw added.
        nodePatch[id] = { labelOffset: null, anchors: null, ...node }
      }
      const edgePatch: Record<string, Partial<VisualizationEdge>> = {}
      for (const [id, edge] of Object.entries(snap.edges)) {
        // An edge that had no saved attachment gets it cleared again.
        edgePatch[id] = { ...CLEARED_ATTACHMENT, ...edge }
      }
      // An edge first saved after the snapshot goes back to its default.
      for (const id of Object.keys(current?.edges || {})) {
        if (!snap.edges[id]) {
          edgePatch[id] = { ...CLEARED_ATTACHMENT, artifactId: id, waypoints: [] }
        }
      }
      onNodesMovedRef.current(nodePatch, edgePatch)
      setLayoutEpoch((n) => n + 1)
      setHistoryTick((n) => n + 1)
    },
    [],
  )

  const handleUndo = useCallback(() => {
    const viz = viewRef.current?.visualization
    if (!viz) return
    const prev = vizHistoryRef.current.undo({
      nodes: viz.nodes,
      edges: viz.edges,
    })
    if (prev) restoreVizSnapshot(prev, viz)
  }, [restoreVizSnapshot])

  const handleRedo = useCallback(() => {
    const viz = viewRef.current?.visualization
    if (!viz) return
    const next = vizHistoryRef.current.redo({
      nodes: viz.nodes,
      edges: viz.edges,
    })
    if (next) restoreVizSnapshot(next, viz)
  }, [restoreVizSnapshot])

  const handleFlipPorts = useCallback(
    (axis: 'horizontal' | 'vertical') => {
      const semantic = viewRef.current?.semantic
      if (!semantic) return
      const partIds = new Set(
        selectedIdsRef.current.filter((id) => semantic[id]?.kind === 'part'),
      )
      if (!partIds.size) return
      // Compute moves sync from live nodes — never build the persist patch
      // inside a setState updater (React may defer it; patch stayed empty).
      const moves = collectFlipPortMoves(
        nodesRef.current.map((node) => {
          const data = node.data as PartNodeData
          const size = nodeBoxSize(node, {
            height: viewRef.current?.visualization.nodes[node.id]?.height,
          })
          return {
            id: node.id,
            height: size.height,
            ports: data.ports || [],
            isBoundary: !!data.isBoundary,
          }
        }),
        partIds,
        axis,
      )
      if (!moves.length) return
      pushVizHistory()
      handlePortsMovedRef.current(moves)
    },
    [pushVizHistory],
  )

  const handlePortSelect = useCallback((portId: string) => {
    setSelectedPortIds((prev) =>
      prev.includes(portId)
        ? prev.filter((id) => id !== portId)
        : [...prev, portId],
    )
  }, [])
  handlePortSelectRef.current = handlePortSelect

  const handlePortsBoxed = useCallback((portIds: string[]) => {
    setSelectedPortIds((prev) => {
      const next = new Set(prev)
      for (const id of portIds) next.add(id)
      return [...next]
    })
  }, [])

  /** Listeners always on in structure; Option+Shift checked on the pointer event. */
  const portMarqueeEnabled = !printMode && isStructure

  const handleDistributePorts = useCallback(
    (axis: 'horizontal' | 'vertical') => {
      if (selectedPortIds.length < 2) return
      const wanted = new Set(selectedPortIds)
      const moves: PortMove[] = []
      for (const node of nodesRef.current) {
        const data = node.data as PartNodeData | undefined
        if (!data?.ports?.length) continue
        const picked = data.ports.filter((p) => wanted.has(p.id))
        if (!picked.length) continue
        const size = nodeBoxSize(node, {
          width: viewRef.current?.visualization.nodes[node.id]?.width,
          height: viewRef.current?.visualization.nodes[node.id]?.height,
        })
        moves.push(
          ...collectDistributePortMoves(
            picked.map((p) => ({
              id: p.id,
              side: p.side,
              offset: p.offset,
            })),
            axis,
            {
              width: size.width,
              height: size.height,
              isBoundary: !!data.isBoundary,
            },
          ),
        )
      }
      if (!moves.length) return
      pushVizHistory()
      handlePortsMovedRef.current(moves)
    },
    [selectedPortIds, pushVizHistory],
  )

  const handleUpdateJumpers = useCallback(() => {
    if (!showJumpersRef.current) return
    const routeEdges = edgesRef.current.filter((edge) => {
      const data = (edge.data || {}) as SysmlEdgeData
      return data.routing === 'angular' || !data.routing
    })
    if (!routeEdges.length) return
    pushVizHistory()
    const jumpsById = computeUpdateJumpers(nodesRef.current, routeEdges)
    setEdges((current) =>
      current.map((edge) => {
        const jumps = jumpsById.get(edge.id)
        if (!jumps) {
          const data = (edge.data || {}) as SysmlEdgeData
          if (!data.jumps?.length) return edge
          return {
            ...edge,
            data: { ...data, jumps: [] } satisfies SysmlEdgeData,
          }
        }
        const data = (edge.data || {}) as SysmlEdgeData
        return {
          ...edge,
          data: { ...data, jumps } satisfies SysmlEdgeData,
        }
      }),
    )
  }, [pushVizHistory])

  const handlePortMoved = useCallback(
    (portId: string, side: PortSide, offset: number) => {
      handlePortsMovedRef.current([{ portId, side, offset }])
    },
    [],
  )

  const handlePortLabelMoved = useCallback(
    (portId: string, labelOffset: PortLabelOffset | null) => {
      pushVizHistory()
      setNodes((current) => applyPortLabelMoveToNodes(current, portId, labelOffset))
      onNodesMovedRef.current(
        { [portId]: { artifactId: portId, labelOffset } },
        undefined,
        viewRef.current?.view.id,
      )
    },
    [pushVizHistory],
  )

  const handlePortsMoved = useCallback((moves: PortMove[]) => {
    if (!moves.length) return
    let nextNodes: Node[] = []
    setNodes((current) => {
      nextNodes = applyPortMovesToNodes(current, moves)
      return nextNodes
    })
    const movedIds = new Set(moves.map((m) => m.portId))
    const connected = edgesRef.current.filter((edge) => {
      const src = edge.sourceHandle || ''
      const tgt = (edge.targetHandle || '').replace(/^target:/, '')
      return movedIds.has(src) || movedIds.has(tgt)
    })
    // Include angular bindings and connections attached to moved ports.
    const angular = connected.filter((edge) => {
      const data = (edge.data || {}) as SysmlEdgeData
      return (data.routing || 'angular') === 'angular'
    })
    if (angular.length) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const nodesForRoute =
            nodesRef.current.length > 0 ? nodesRef.current : nextNodes
          // Always include bindings so proxy binds follow the port after Flip /
          // Distribute / drag (Settings toggle still gates bulk Redraw).
          applyRedrawConnectionsRef.current(nodesForRoute, angular, {
            includeBindings: true,
          })
        })
      })
    }
    if (onPortsMovedRef.current) {
      onPortsMovedRef.current(moves)
      return
    }
    if (moves.length === 1) {
      const m = moves[0]!
      onPortMovedRef.current(m.portId, m.side, m.offset)
      return
    }
    const patch: Record<string, Partial<VisualizationNode>> = {}
    for (const m of moves) {
      patch[m.portId] = {
        artifactId: m.portId,
        side: m.side,
        offset: m.offset,
      }
    }
    onNodesMovedRef.current(patch)
  }, [])

  const handleRelationEndDrag = useCallback(
    (
      artifactId: string,
      end: 'source' | 'target',
      side: PortSide,
      offset: number,
      persist = false,
    ) => {
      const { edges: next, persist: payload } = applyRelationEndDrag(
        edgesRef.current,
        artifactId,
        end,
        side,
        offset,
        persist,
      )
      setEdges(next)
      setNodes((ns) => applyRelationHandlesToNodes(ns, next))
      // Persist only on pointer-up — mid-drag PATCH races corrupt project.json.
      // Call outside setEdges so StrictMode double-invoke cannot double-PATCH.
      if (payload) {
        queueMicrotask(() =>
          onRelationEndMovedRef.current?.(
            payload.artifactId,
            payload.end,
            payload.side,
            payload.offset,
            payload.companion,
          ),
        )
      }
    },
    [],
  )

  const handleAnchorDrag = useCallback(
    (
      nodeId: string,
      anchorId: string,
      side: PortSide,
      offset: number,
      persist = false,
    ) => {
      const node = nodesRef.current.find((n) => n.id === nodeId)
      const raw =
        (node?.data as { anchors?: BoundaryAnchor[] } | undefined)?.anchors || []
      // Use-case / actor diagrams own exact relation anchors — do not inject
      // defaults (requirements on a use case diagram flag `exactAnchors`).
      const base =
        node?.type === 'useCase' ||
        node?.type === 'actor' ||
        (node?.data as { exactAnchors?: boolean } | undefined)?.exactAnchors
          ? raw
          : resolveAnchors(raw)
      const anchors = base.map((a) =>
        a.id === anchorId ? { ...a, side, offset } : a,
      )
      setNodes((ns) =>
        ns.map((n) =>
          n.id === nodeId ? { ...n, data: { ...n.data, anchors } } : n,
        ),
      )
      const edgePatch: Record<string, Partial<VisualizationEdge>> = {}
      const nextEdges = edgesRef.current.map((e) => {
        const data = (e.data || {}) as SysmlEdgeData
        const srcHit =
          e.source === nodeId &&
          (e.sourceHandle === anchorId || data.sourceAnchorId === anchorId)
        const tgtHit =
          e.target === nodeId &&
          (e.targetHandle === `target:${anchorId}` ||
            data.targetAnchorId === anchorId)
        if (!srcHit && !tgtHit) return e
        if (persist) {
          edgePatch[e.id] = {
            artifactId: e.id,
            routing: (data.routing as VisualizationEdge['routing']) || 'direct',
            ...(srcHit
              ? {
                  sourceSide: side,
                  sourceOffset: offset,
                  sourceAnchorId: anchorId,
                }
              : {}),
            ...(tgtHit
              ? {
                  targetSide: side,
                  targetOffset: offset,
                  targetAnchorId: anchorId,
                }
              : {}),
          }
        }
        return {
          ...e,
          data: {
            ...data,
            ...(srcHit
              ? {
                  sourceSide: side,
                  sourceOffset: offset,
                  sourceAnchorId: anchorId,
                }
              : {}),
            ...(tgtHit
              ? {
                  targetSide: side,
                  targetOffset: offset,
                  targetAnchorId: anchorId,
                }
              : {}),
          },
        }
      })
      setEdges(nextEdges)
      if (persist) {
        queueMicrotask(() =>
          onNodesMovedRef.current(
            { [nodeId]: { artifactId: nodeId, anchors } },
            Object.keys(edgePatch).length ? edgePatch : undefined,
          ),
        )
      }
    },
    [],
  )

  const handleAddAnchor = useCallback((nodeId: string, side: PortSide, offset: number) => {
    const node = nodesRef.current.find((n) => n.id === nodeId)
    const added: BoundaryAnchor = {
      id: `extra-${Date.now()}`,
      side,
      offset,
    }
    const anchors = [
      ...resolveAnchors(
        (node?.data as { anchors?: BoundaryAnchor[] } | undefined)?.anchors,
      ),
      added,
    ]
    setNodes((ns) =>
      ns.map((n) =>
        n.id === nodeId ? { ...n, data: { ...n.data, anchors } } : n,
      ),
    )
    const selected = new Set(selectedIdsRef.current)
    const connected = edgesRef.current.filter(
      (e) => e.source === nodeId || e.target === nodeId,
    )
    const preferred =
      connected.find((e) => selected.has(e.id)) ||
      connected.find((e) => e.target === nodeId) ||
      connected[0]
    let edgePatch: Record<string, Partial<VisualizationEdge>> | undefined
    if (preferred) {
      const asTarget = preferred.target === nodeId
      const data = (preferred.data || {}) as SysmlEdgeData
      const routing = (data.routing as VisualizationEdge['routing']) || 'direct'
      setEdges((es) =>
        es.map((e) => {
          if (e.id !== preferred.id) return e
          if (asTarget) {
            return {
              ...e,
              targetHandle: `target:${added.id}`,
              data: {
                ...(e.data as object),
                targetSide: side,
                targetOffset: offset,
                targetAnchorId: added.id,
              },
            }
          }
          return {
            ...e,
            sourceHandle: added.id,
            data: {
              ...(e.data as object),
              sourceSide: side,
              sourceOffset: offset,
              sourceAnchorId: added.id,
            },
          }
        }),
      )
      edgePatch = {
        [preferred.id]: asTarget
          ? {
              artifactId: preferred.id,
              routing,
              targetSide: side,
              targetOffset: offset,
              targetAnchorId: added.id,
            }
          : {
              artifactId: preferred.id,
              routing,
              sourceSide: side,
              sourceOffset: offset,
              sourceAnchorId: added.id,
            },
      }
    }
    queueMicrotask(() =>
      onNodesMovedRef.current(
        { [nodeId]: { artifactId: nodeId, anchors } },
        edgePatch,
      ),
    )
  }, [])

  applyRedrawConnectionsRef.current = applyRedrawConnections
  handlePortMovedRef.current = handlePortMoved
  handlePortsMovedRef.current = handlePortsMoved
  handlePortLabelMovedRef.current = handlePortLabelMoved
  handleRelationEndDragRef.current = handleRelationEndDrag
  handleAnchorDragRef.current = handleAnchorDrag
  handleAddAnchorRef.current = handleAddAnchor
  redrawConnectionsRef.current = (n, e, opts) =>
    applyRedrawConnectionsRef.current(n, e, opts)

  useEffect(() => {
    const req = autorouteRequest
    if (!req?.connectionId || req.seq == null) return
    if (req.seq === lastAutorouteSeqRef.current) return
    lastAutorouteSeqRef.current = req.seq
    if (mode === 'useCase') {
      const { nodes: nextNodes, edges: next, edgePatch, nodePatch } =
        redrawUseCaseRelations(nodesRef.current, edgesRef.current, {
          onlyId: req.connectionId,
        })
      if (!Object.keys(edgePatch).length) return
      setNodes(nextNodes)
      setEdges(next)
      onNodesMovedRef.current(nodePatch, edgePatch)
      return
    }
    if (!isStructure) return
    const edge = edgesRef.current.find((e) => e.id === req.connectionId)
    if (!edge) return
    const data = (edge.data || {}) as SysmlEdgeData
    if ((data.routing || 'angular') !== 'angular') return
    applyRedrawConnectionsRef.current(nodesRef.current, [edge])
  }, [autorouteRequest?.connectionId, autorouteRequest?.seq, isStructure, mode])

  const lastGeometrySeqRef = useRef<number | null>(null)
  useEffect(() => {
    const req = geometryRequest
    if (!req || req.seq === lastGeometrySeqRef.current) return
    lastGeometrySeqRef.current = req.seq
    setNodes((current) => applySavedGeometry(current, req.nodes))
  }, [geometryRequest?.seq])

  // One-shot obstacle routing after opening a structure view (not during edge render).
  useEffect(() => {
    const pending = pendingAutoRouteRef.current
    if (!pending || pending.viewKey !== viewKey) return
    if (!isStructure || !nodes.length) return
    pendingAutoRouteRef.current = null
    // After waypoint sync in this commit, so we don't get clobbered by stale viz.
    queueMicrotask(() =>
      applyRedrawConnectionsRef.current(pending.nodes, pending.edges),
    )
  }, [viewKey, isStructure, nodes.length])

  /** Artefacts (absolute geometry) for Layout Rules / constraints. */
  const layoutArtefacts = useCallback((): LayoutArtefact[] => {
    if (!view) return []
    const byId = new Map(nodes.map((n) => [n.id, n]))
    return nodes
      .filter((n) => view.semantic[n.id])
      .map((n): LayoutArtefact => {
        const el = view.semantic[n.id]
        const origin = absoluteNodeOrigin(n, byId)
        return {
          id: n.id,
          name: el.name,
          kind: el.kind,
          parentId: el.parentId ?? null,
          x: origin.x,
          y: origin.y,
          width: Number(n.style?.width) || n.width || 100,
          height: Number(n.style?.height) || n.height || 40,
        }
      })
  }, [nodes, view])

  /**
   * Root boundary id: the frame AutoLayout keeps in place (a drawn whitebox
   * root that holds every other node); null for package-style views, so the
   * scopes and the layout agree on what "whole diagram" means.
   */
  const boundaryIdForConstraints = useCallback(
    (): string | null => layoutBoundaryId(nodes),
    [nodes],
  )

  /** Hard constraints for the hierarchic pipeline from rules + layered config. */
  const constraintsFor = useCallback(
    (
      scopes: LayoutScope[],
      directives: AutoLayoutDirectives,
    ) =>
      buildScopeConstraints(
        normalizeLayoutScopes(scopes),
        layoutArtefacts(),
        asAngularForLayout(edges, {
          includeBindings: includeBindingsRef.current,
        }).map((e) => ({ source: e.source, target: e.target })),
        {
          direction: layerDirectionForHierarchic(
            clampHierarchicOptions(directives.hierarchic).direction,
          ),
          rootId: boundaryIdForConstraints(),
        },
      ),
    [edges, layoutArtefacts, boundaryIdForConstraints],
  )

  const applyAutoLayout = useCallback(async (input: AutoLayoutDirectives) => {
    // Include direct connections too — otherwise ELK sees no edges and stacks
    // every part in one vertical column, and routing stays "direct".
    setAutoLayoutBusy(true)
    try {
    const isHierarchic =
      (input.mode ?? 'simple') === 'advanced' && input.pipeline === 'hierarchic'
    const directives: AutoLayoutDirectives =
      isHierarchic && !input.constraints
        ? {
            ...input,
            constraints: constraintsFor(view?.layoutScopes || [], input),
          }
        : input
    const edgeKinds =
      directives.edgeKinds ??
      resolveLayoutEdgeKinds(
        view?.autoLayoutEdgeKinds,
        edges,
        includeBindingsRef.current,
      )
    // Connections / bindings are routed as before; the "Place by" choice
    // decides which edges (relations included) pull nodes together.
    const { routed: structureEdges, placement: placementEdges } =
      layoutEdgesFor(edges, edgeKinds, {
        routeBindings: includeBindingsRef.current,
      })
    const existing = structureEdges.map((edge) => {
      const data = (edge.data || {}) as SysmlEdgeData
      return { id: edge.id, waypoints: data.waypoints || [] }
    })
    const planned = await planStructureRoutes({
      mode: 'full',
      layoutNodes: true,
      nodes,
      edges: structureEdges,
      placementEdges,
      existingRoutes: existing,
      separation: connectionSeparation,
      computeJumpers: showJumpersRef.current,
      directives,
    })
    if (!Object.keys(planned.nodes).length && !planned.routes.length) return
    if (!sameEdgeKinds(edgeKinds, view?.autoLayoutEdgeKinds)) {
      onAutoLayoutEdgeKindsChangeRef.current?.(edgeKinds)
    }

    // Use cases keep their fixed size; only their place changes.
    const layoutNodes = keepFixedNodeSizes(planned.nodes, nodes)
    const nextNodes = Object.keys(layoutNodes).length
      ? nodes.map((node) => {
          const patch = layoutNodes[node.id]
          if (!patch) {
            const data = node.data as PartNodeData
            if (!data?.ports?.length) return node
            return {
              ...node,
              data: {
                ...data,
                ports: data.ports.map((p) => {
                  const pp = layoutNodes[p.id]
                  if (!pp) return p
                  return {
                    ...p,
                    side: (pp.side as PortSide) || p.side,
                    offset: pp.offset ?? p.offset,
                  }
                }),
              },
            }
          }
          const data = node.data as PartNodeData
          return {
            ...node,
            position:
              patch.x != null && patch.y != null
                ? { x: patch.x, y: patch.y }
                : node.position,
            width: patch.width ?? node.width,
            height: patch.height ?? node.height,
            style: {
              ...node.style,
              width:
                patch.width ??
                nodeExtentSize(node).width ??
                node.width,
              height:
                patch.height ??
                nodeExtentSize(node).height ??
                node.height,
            },
            data: data?.ports
              ? {
                  ...data,
                  ports: data.ports.map((p) => {
                    const pp = layoutNodes[p.id]
                    if (!pp) return p
                    return {
                      ...p,
                      side: (pp.side as PortSide) || p.side,
                      offset: pp.offset ?? p.offset,
                    }
                  }),
                }
              : node.data,
          }
        })
      : nodes

    const routed = planned.routes
    const byId = new Map(routed.map((r) => [r.id, r]))
    const liveBounds = boundaryFlowBounds(nextNodes)
    const nextEdges = syncInternalEdgeBounds(
      nextNodes,
      edges.map((edge) => {
        const r = byId.get(edge.id)
        if (!r) return edge
        const data = (edge.data || {}) as SysmlEdgeData
        return {
          ...edge,
          data: {
            ...data,
            routing: 'angular' as const,
            waypoints: r.waypoints,
            jumps: r.jumps || [],
            ...(liveBounds && (data.internal || data.parentBounds)
              ? { parentBounds: liveBounds }
              : {}),
          } satisfies SysmlEdgeData,
        }
      }),
    )
    const edgePatch: Record<string, Partial<VisualizationEdge>> = {}
    for (const r of routed) {
      edgePatch[r.id] = {
        artifactId: r.id,
        routing: 'angular',
        waypoints: r.waypoints,
      }
    }

    setNodes(nextNodes)
    setEdges(nextEdges)
    onNodesMovedRef.current(layoutNodes, edgePatch)
    setLayoutEpoch((n) => n + 1)
    // Remember the choice without the per-run constraints snapshot; the
    // edge kinds belong to the view and come from it next time.
    setAutoLayoutDirectives({
      ...directives,
      constraints: undefined,
      edgeKinds: undefined,
    })
    setAutoLayoutOpen(false)
    } finally {
      setAutoLayoutBusy(false)
    }
  }, [
    nodes,
    edges,
    connectionSeparation,
    constraintsFor,
    view?.layoutScopes,
    view?.autoLayoutEdgeKinds,
  ])

  // Hide jumpers immediately when the setting turns off (keep waypoints).
  useEffect(() => {
    if (showJumpers) return
    setEdges((current) =>
      current.map((edge) => {
        const data = (edge.data || {}) as SysmlEdgeData
        if (!data.jumps?.length) return edge
        return {
          ...edge,
          data: { ...data, jumps: [] } satisfies SysmlEdgeData,
        }
      }),
    )
  }, [showJumpers])

  // Clear undo stack and port multi-select when switching views.
  useEffect(() => {
    const key = view?.view.id ?? null
    if (viewKeyRef.current && key && viewKeyRef.current !== key) {
      vizHistoryRef.current.clear()
      setHistoryTick((n) => n + 1)
      setSelectedPortIds([])
    }
  }, [view?.view.id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      handleCanvasShortcut(e, {
        undo: handleUndo,
        redo: handleRedo,
        selectAll: () => {
          const ids = allDiagramIds(nodesRef.current, edgesRef.current)
          onSelectionFromFlowRef.current?.(ids)
        },
      })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handleUndo, handleRedo])

  const selectedDirectAlign = useMemo(() => {
    if (selectedIds.length !== 1) return null
    const edge = edges.find((e) => e.id === selectedIds[0])
    if (!edge) return null
    return resolveDirectConnectionAlignTarget(edge, nodes)
  }, [selectedIds, edges, nodes])

  const applyDirectConnectionAlign = useCallback(
    (mode: ConnectionAlignMode) => {
      if (!selectedDirectAlign) return
      // Source (first / from) port is always the fixed reference.
      const { patch } = alignDirectConnection(
        mode,
        selectedDirectAlign.srcPart,
        selectedDirectAlign.tgtPart,
        selectedDirectAlign.srcPort,
        selectedDirectAlign.tgtPort,
        'src',
      )
      if (!Object.keys(patch).length) return
      let nextNodes: Node[] = []
      setNodes((current) => {
        nextNodes = current.map((node) => {
          const data = node.data as PartNodeData | undefined
          if (!data?.ports?.length) return node
          let changed = false
          const ports = data.ports.map((p) => {
            const pp = patch[p.id]
            if (!pp) return p
            changed = true
            return {
              ...p,
              side: (pp.side as PortSide) || p.side,
              offset: pp.offset ?? p.offset,
            }
          })
          return changed ? { ...node, data: { ...data, ports } } : node
        })
        return nextNodes
      })
      onNodesMoved(patch)
      // Force edge path refresh after handles move (direct line uses RF ends).
      const edgeId = selectedIds[0]
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const nodesForRoute =
            nodesRef.current.length > 0 ? nodesRef.current : nextNodes
          setEdges((current) =>
            current.map((edge) => {
              if (edge.id !== edgeId) return edge
              const data = (edge.data || {}) as SysmlEdgeData
              return {
                ...edge,
                data: { ...data },
              }
            }),
          )
          // Angular edges need full reroute; direct just needs handle sync above.
          const edge = edgesRef.current.find((e) => e.id === edgeId)
          if (
            edge &&
            ((edge.data || {}) as SysmlEdgeData).routing === 'angular'
          ) {
            applyRedrawConnectionsRef.current(nodesForRoute, [edge])
          }
        })
      })
      setLayoutEpoch((n) => n + 1)
    },
    [selectedDirectAlign, selectedIds, onNodesMoved],
  )

  const handleSelectionChange = useCallback(
    ({
      nodes: selNodes,
      edges: selEdges,
    }: {
      nodes: { id: string }[]
      edges: { id: string }[]
    }) => {
      const report = onSelectionFromFlowRef.current
      if (!report) return
      // Single clicks go through onNodeClick / onEdgeClick. Marquee and
      // overlapping hits report more than one id.
      if (selNodes.length + selEdges.length <= 1) return
      const ordered = [
        ...nodesRef.current
          .filter((n) => selNodes.some((s) => s.id === n.id))
          .map((n) => n.id),
        ...edgesRef.current
          .filter((e) => selEdges.some((s) => s.id === e.id))
          .map((e) => e.id),
      ]
      const current = selectedIdsRef.current
      if (
        ordered.length === current.length &&
        ordered.every((id, i) => id === current[i])
      ) {
        return
      }
      report(ordered)
    },
    [],
  )

  if (!view) {
    return (
      <div className="canvas-empty">
        <p>Select a view or add a SysML file to begin.</p>
      </div>
    )
  }

  if (view.modeError) {
    return (
      <div className="canvas-empty mode-error">
        {!printMode && (
          <div className="diagram-mode-badge">{DIAGRAM_MODE_LABELS[mode] || mode}</div>
        )}
        <p>{view.modeError}</p>
      </div>
    )
  }

  if (mode === 'requirementTable') {
    const filteredReq = filterViewPayload(view, modelSemantic)
    const rows = buildRequirementRows(
      filteredReq.semantic,
      reqTableMode,
      requirementDisplay,
      modelSemantic ?? view.semantic,
    )
    return (
      <div className="diagram-canvas requirement-table-canvas">
        {!printMode && (
          <div className="diagram-canvas-header">
            <strong className="diagram-view-name">{view.view.name}</strong>
            <span className="diagram-mode-badge">
              {DIAGRAM_MODE_LABELS.requirementTable}
            </span>
            <div className="redraw-actions">
              <DiagramEditToolbar
                view={view}
                selectedIds={selectedIds}
                onNodesMoved={onNodesMoved}
                beforeMutation={pushVizHistory}
              />
              <button
                type="button"
                className={reqTableMode === 'flat' ? 'active' : ''}
                onClick={() => setReqTableMode('flat')}
              >
                Flat
              </button>
              <button
                type="button"
                className={reqTableMode === 'hierarchical' ? 'active' : ''}
                onClick={() => setReqTableMode('hierarchical')}
              >
                Hierarchical
              </button>
            </div>
          </div>
        )}
        <RequirementTable
          rows={rows}
          selectedIds={selectedIds}
          onSelect={onSelectArtifact}
          onRowDoubleClick={
            printMode || !onNodeDoubleClick
              ? undefined
              : (id) => onNodeDoubleClick(id, 'requirement')
          }
        />
      </div>
    )
  }

  if (mode === 'realizationMatrix' && view.realization && view.matrixColumns) {
    const matrix = buildRealizationMatrix(
      {
        semantic: view.semantic,
        realization: view.realization,
        matrixColumns: view.matrixColumns,
        matrixLabels: view.matrixLabels,
      },
      matrixOptions(view.realizationMatrix),
    )
    return (
      <div className="diagram-canvas requirement-table-canvas">
        {!printMode && (
          <div className="diagram-canvas-header">
            <strong className="diagram-view-name">{view.view.name}</strong>
            <span className="diagram-mode-badge">
              {DIAGRAM_MODE_LABELS.realizationMatrix}
            </span>
          </div>
        )}
        <RealizationMatrix
          matrix={matrix}
          selectedIds={selectedIds}
          onSelect={onSelectArtifact}
          onOptionsChange={(layout) => onRealizationMatrixChange?.(layout)}
          onExport={(text) => downloadText(matrixFileName(view.view.name), text)}
        />
      </div>
    )
  }

  // Align / distribute work on every movable diagram node (parts,
  // interfaces, requirements, use cases, actors), not only parts.
  const arrangeIds = arrangeableNodeIds(nodes, selectedIds)
  const applyArrangePatch = (patch: Record<string, Partial<VisualizationNode>>) => {
    if (!Object.keys(patch).length) return
    pushVizHistory()
    setNodes((current) => applyAlignPatchToFlowNodes(current, patch))
    onNodesMoved(patch)
  }
  const distributeSelectedNodes = (axis: 'horizontal' | 'vertical') =>
    applyArrangePatch(distributeFlowSelection(nodes, arrangeIds, axis).patch)
  const alignSelectedNodes = (axis: 'horizontal' | 'vertical') =>
    applyArrangePatch(alignFlowSelection(nodes, arrangeIds, axis).patch)
  const renderNodeArrangeButtons = () => (
    <>
      {arrangeIds.length >= 3 ? (
        <>
          <IconToolbarButton
            icon={TOOLBAR_ICONS.distributeH}
            title="Distribute selected elements horizontally (even center spacing)"
            onClick={() => distributeSelectedNodes('horizontal')}
          />
          <IconToolbarButton
            icon={TOOLBAR_ICONS.distributeV}
            title="Distribute selected elements vertically (even center spacing)"
            onClick={() => distributeSelectedNodes('vertical')}
          />
        </>
      ) : null}
      {arrangeIds.length >= 2 ? (
        <>
          <IconToolbarButton
            icon={TOOLBAR_ICONS.alignH}
            title="Align selected to first selected (horizontal = same Y)"
            onClick={() => alignSelectedNodes('horizontal')}
          />
          <IconToolbarButton
            icon={TOOLBAR_ICONS.alignV}
            title="Align selected to first selected (vertical = same X)"
            onClick={() => alignSelectedNodes('vertical')}
          />
        </>
      ) : null}
    </>
  )

  return (
    <div
      className={[
        'diagram-canvas',
        portMoveMode ? 'tool-move-ports' : 'tool-connect',
        printMode ? 'diagram-canvas-print' : '',
        printMode ? '' : handleVisibilityClass(portMoveMode),
      ]
        .filter(Boolean)
        .join(' ')}
      data-theme={captureLight ? 'light' : undefined}
    >
      {!printMode && (
        <div className="diagram-canvas-header">
          <strong className="diagram-view-name">{view.view.name}</strong>
          <span className="diagram-mode-badge">{DIAGRAM_MODE_LABELS[mode] || mode}</span>
          <div className="redraw-actions">
            {onBackView ? (
              <button
                type="button"
                onClick={() => onBackView()}
                title="Go to previous diagram"
              >
                Back
              </button>
            ) : null}
            <IconToolbarButton
              icon={TOOLBAR_ICONS.undo}
              title="Undo (Ctrl/Cmd+Z)"
              disabled={historyTick >= 0 && !vizHistoryRef.current.canUndo()}
              onClick={handleUndo}
            />
            <IconToolbarButton
              icon={TOOLBAR_ICONS.redo}
              title="Redo (Ctrl/Cmd+Y)"
              disabled={historyTick >= 0 && !vizHistoryRef.current.canRedo()}
              onClick={handleRedo}
            />
            <DiagramEditToolbar
              view={view}
              selectedIds={selectedIds}
              onNodesMoved={onNodesMoved}
              beforeMutation={pushVizHistory}
            />
            <IconToolbarButton
              icon={TOOLBAR_ICONS.copy}
              title="Copy diagram image to clipboard (always light theme, white background)"
              disabled={copyState === 'busy'}
              statusLabel={
                copyState === 'busy'
                  ? 'Copying…'
                  : copyState === 'ok'
                    ? 'Copied'
                    : copyState === 'err'
                      ? 'Copy failed'
                      : undefined
              }
              onClick={onCopyImage}
            />
            {isStructure ? (
              <>
                <IconToolbarButton
                  icon={TOOLBAR_ICONS.layoutRules}
                  title="Layout Rules"
                  onClick={() => setLayoutWizardOpen(true)}
                />
                <IconToolbarButton
                  icon={TOOLBAR_ICONS.autoLayout}
                  title="Open AutoLayout directives, then place parts/ports and route connections"
                  onClick={() => setAutoLayoutOpen(true)}
                />
                <button
                  type="button"
                  onClick={() => {
                    pushVizHistory()
                    applyRedrawConnections()
                  }}
                  title="Reroute connections around parts using current port placement (does not move parts or ports)"
                >
                  Redraw: Connections
                </button>
                <button
                  type="button"
                  disabled={!hasRedrawableRelations(edges)}
                  onClick={() => {
                    const {
                      nodes: nextNodes,
                      edges: next,
                      edgePatch,
                      nodePatch,
                    } = redrawStructureRelations(nodes, edges)
                    if (!Object.keys(edgePatch).length) return
                    pushVizHistory()
                    setNodes(nextNodes)
                    setEdges(next)
                    onNodesMovedRef.current(nodePatch, edgePatch)
                  }}
                  title="Redraw dependency, satisfy, include, allocation and other relations as straight lines between the facing borders (does not move nodes)"
                >
                  Redraw: Relations
                </button>
                <IconToolbarButton
                  icon={TOOLBAR_ICONS.flipH}
                  title="Flip port placement horizontal"
                  disabled={
                    !selectedIds.some(
                      (id) => view.semantic[id]?.kind === 'part',
                    )
                  }
                  onClick={() => handleFlipPorts('horizontal')}
                />
                <IconToolbarButton
                  icon={TOOLBAR_ICONS.flipV}
                  title="Flip port placement vertical"
                  disabled={
                    !selectedIds.some(
                      (id) => view.semantic[id]?.kind === 'part',
                    )
                  }
                  onClick={() => handleFlipPorts('vertical')}
                />
                {selectedPortIds.length >= 2 || arrangeIds.length >= 3 ? (
                  <>
                    <IconToolbarButton
                      icon={TOOLBAR_ICONS.distributeH}
                      title={
                        selectedPortIds.length >= 2
                          ? 'Distribute selected ports horizontally (even spacing between extremes)'
                          : 'Distribute selected elements horizontally (even center spacing)'
                      }
                      onClick={() => {
                        if (selectedPortIds.length >= 2) {
                          handleDistributePorts('horizontal')
                          return
                        }
                        distributeSelectedNodes('horizontal')
                      }}
                    />
                    <IconToolbarButton
                      icon={TOOLBAR_ICONS.distributeV}
                      title={
                        selectedPortIds.length >= 2
                          ? 'Distribute selected ports vertically (even spacing between extremes)'
                          : 'Distribute selected elements vertically (even center spacing)'
                      }
                      onClick={() => {
                        if (selectedPortIds.length >= 2) {
                          handleDistributePorts('vertical')
                          return
                        }
                        distributeSelectedNodes('vertical')
                      }}
                    />
                  </>
                ) : null}
                {showJumpers ? (
                  <IconToolbarButton
                    icon={TOOLBAR_ICONS.updateJumpers}
                    title="Update jumpers"
                    onClick={handleUpdateJumpers}
                  />
                ) : null}
                {selectedIds.length >= 2 || selectedDirectAlign ? (
                  <>
                    <IconToolbarButton
                      icon={TOOLBAR_ICONS.alignH}
                      title={
                        selectedDirectAlign
                          ? 'Align target port to source port X (vertical line)'
                          : 'Align selected to first selected (horizontal = same Y)'
                      }
                      disabled={
                        !!selectedDirectAlign &&
                        !canAlignDirectConnection(
                          'sameX',
                          selectedDirectAlign.srcPart,
                          selectedDirectAlign.tgtPart,
                          selectedDirectAlign.srcPort,
                          selectedDirectAlign.tgtPort,
                          'src',
                        )
                      }
                      onClick={() => {
                        if (selectedDirectAlign) {
                          pushVizHistory()
                          applyDirectConnectionAlign('sameX')
                          return
                        }
                        alignSelectedNodes('horizontal')
                      }}
                    />
                    <IconToolbarButton
                      icon={TOOLBAR_ICONS.alignV}
                      title={
                        selectedDirectAlign
                          ? 'Align target port to source port Y (horizontal line)'
                          : 'Align selected to first selected (vertical = same X)'
                      }
                      disabled={
                        !!selectedDirectAlign &&
                        !canAlignDirectConnection(
                          'sameY',
                          selectedDirectAlign.srcPart,
                          selectedDirectAlign.tgtPart,
                          selectedDirectAlign.srcPort,
                          selectedDirectAlign.tgtPort,
                          'src',
                        )
                      }
                      onClick={() => {
                        if (selectedDirectAlign) {
                          pushVizHistory()
                          applyDirectConnectionAlign('sameY')
                          return
                        }
                        alignSelectedNodes('vertical')
                      }}
                    />
                  </>
                ) : null}
              </>
            ) : mode === 'useCaseRealization' ? (
              <>
                <div className="realization-lane-switch" role="group" aria-label="Lanes">
                  {REALIZATION_LANE_MODES.map(({ id, label, title }) => (
                    <button
                      key={id}
                      type="button"
                      className={(view.useCaseRealizationLayout?.lanes ?? 'whitebox') === id ? 'active' : ''}
                      aria-pressed={(view.useCaseRealizationLayout?.lanes ?? 'whitebox') === id}
                      data-lane-mode={id}
                      title={title}
                      onClick={() =>
                        onUseCaseRealizationLayoutChangeRef.current?.({
                          ...(view.useCaseRealizationLayout ?? {}),
                          lanes: id,
                        })
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => applyRedraw('TD')}
                  title="Forget the lane order and widths"
                >
                  Redraw
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => applyRedraw('TD')} title="Redraw top-down">
                  Redraw: TD
                </button>
                <button type="button" onClick={() => applyRedraw('LR')} title="Redraw left-right">
                  Redraw: LR
                </button>
                {mode === 'actionFlow' ? (
                  <button
                    type="button"
                    onClick={applyRedrawFlowConnections}
                    title="Recompute where each flow line leaves and enters its steps, and route loops beside the flow (does not move nodes)"
                  >
                    Redraw: Connections
                  </button>
                ) : null}
                {mode === 'useCase' ? (
                  <button
                    type="button"
                    onClick={() => {
                      pushVizHistory()
                      const {
                        nodes: nextNodes,
                        edges: next,
                        edgePatch,
                        nodePatch,
                      } = redrawUseCaseRelations(nodes, edges)
                      if (!Object.keys(edgePatch).length) return
                      setNodes(nextNodes)
                      setEdges(next)
                      onNodesMovedRef.current(nodePatch, edgePatch)
                    }}
                    title="Recompute facing anchors for include, extend, and actor associations (does not move nodes)"
                  >
                    Redraw: Relations
                  </button>
                ) : null}
                {mode === 'useCase' ? renderNodeArrangeButtons() : null}
                <IconToolbarButton
                  icon={TOOLBAR_ICONS.layoutRules}
                  title="Layout Rules"
                  onClick={() => setLayoutWizardOpen(true)}
                />
              </>
            )}
          </div>
        </div>
      )}
      {view && (
        <LayoutWizardDialog
          open={layoutWizardOpen}
          scopes={normalizeLayoutScopes(view.layoutScopes)}
          semantic={view.semantic}
          artefacts={layoutArtefacts()}
          boundaryId={boundaryIdForConstraints()}
          onChangeScopes={(scopes) => onLayoutScopesChange?.(scopes)}
          onApplyLayered={(scopes) => {
            // The whole-diagram scope's layers set the overall direction.
            const top =
              scopes.find((s) => s.enabled && s.target.kind === 'diagram' && s.layering.enabled) ??
              scopes.find((s) => s.enabled && s.layering.enabled)
            const base: AutoLayoutDirectives = {
              ...autoLayoutDirectives,
              mode: 'advanced',
              pipeline: 'hierarchic',
              hierarchic: {
                ...clampHierarchicOptions(autoLayoutDirectives.hierarchic),
                direction: hierarchicDirectionForLayers(
                  top?.layering.direction ?? 'top-down',
                ),
              },
            }
            pushVizHistory()
            setLayoutWizardOpen(false)
            void applyAutoLayout({
              ...base,
              constraints: constraintsFor(scopes, base),
            })
          }}
          onApplyPositions={(positions) => {
            const byId = new Map(nodes.map((n) => [n.id, n]))
            const patch: Record<string, Partial<VisualizationNode>> = {}
            for (const [id, pos] of Object.entries(positions)) {
              const cur = nodes.find((n) => n.id === id)
              if (!cur) continue
              const rel = relativePositionFromFlow(cur, pos, byId)
              if (cur.position.x === rel.x && cur.position.y === rel.y) continue
              patch[id] = { x: rel.x, y: rel.y }
            }
            if (Object.keys(patch).length) {
              setNodes((prev) =>
                prev.map((n) =>
                  patch[n.id]
                    ? {
                        ...n,
                        position: {
                          x: patch[n.id].x ?? n.position.x,
                          y: patch[n.id].y ?? n.position.y,
                        },
                      }
                    : n,
                ),
              )
              onNodesMoved(patch)
            }
            setLayoutWizardOpen(false)
          }}
          onClose={() => setLayoutWizardOpen(false)}
        />
      )}
      <div className="diagram-sheet-host" ref={sheetHostRef}>
        {!printMode && portMoveMode && isStructure && (
          <div className="tool-banner" role="status">
            {shiftHeld
              ? 'Markera portar — klicka eller dra en rektangel'
              : 'Move ports — dra längs partens kant, dra ett portnamn för att flytta det (Option+Shift = markera)'}
          </div>
        )}
        {!printMode && formatPaintMode && (
          <div className="tool-banner" role="status">
            Format paint — click a target
          </div>
        )}
        {!printMode && routeNotice && (
          <div className="tool-banner tool-banner-warn" role="status">
            <span>{routeNotice}</span>
            <button
              type="button"
              className="tool-banner-dismiss"
              onClick={() => setRouteNotice(null)}
              aria-label="Dismiss"
            >
              ×
            </button>
          </div>
        )}
        {!printMode && sheet?.frame?.visible && (
          <div
            className="diagram-paper-frame"
            style={{
              aspectRatio: (() => {
                const s = paperSizeMm(sheet.frame!)
                return `${s.widthMm} / ${s.heightMm}`
              })(),
            }}
          />
        )}
        {!printMode && sheet?.titleBlock && (
          <div
            className={`diagram-title-block pos-${sheet.titleBlock.position}`}
          >
            <div>
              <strong>{sheet.titleBlock.title || 'Untitled'}</strong>
            </div>
            <div className="muted">
              {sheet.titleBlock.drawingId} · v{sheet.titleBlock.version}
            </div>
          </div>
        )}
        <DisplayedRoutesContext.Provider value={displayedRoutes.current}>
        <ReactFlow
          key={`${view.view.id}|${mode}`}
          nodes={nodes}
          edges={edges}
          nodeTypes={allNodeTypes}
          edgeTypes={allEdgeTypes}
          onNodesChange={printMode ? undefined : onNodesChange}
          onNodeDragStart={printMode ? undefined : onNodeDragStart}
          onNodeDrag={printMode ? undefined : onNodeDrag}
          onNodeDragStop={printMode ? undefined : onNodeDragStop}
          onConnect={printMode ? undefined : onConnect}
          onNodeClick={
            printMode
              ? undefined
              : (e, node) => {
                  if (mode !== 'useCaseRealization') {
                    onSelectArtifact(node.id, { shift: e.shiftKey })
                    return
                  }
                  // A step may be drawn more than once, a lane stands for its element.
                  const id = (node.data as { artifactId?: string }).artifactId
                  if (id) onSelectArtifact(id, { shift: e.shiftKey })
                }
          }
          onNodeDoubleClick={
            printMode || !onNodeDoubleClick
              ? undefined
              : (_e, node) => {
                  if (mode === 'useCaseRealization') {
                    const data = node.data as {
                      artifactId?: string
                      calledUseCaseId?: string
                      calledViewId?: string | null
                    }
                    // A call node opens the view of the use case it calls, if there is one.
                    const called = data.calledUseCaseId
                    if (data.calledViewId) {
                      onOpenViewRef.current(data.calledViewId)
                      return
                    }
                    const id = called ?? data.artifactId
                    const el = id ? view?.semantic[id] : undefined
                    if (id && el) onNodeDoubleClick(id, el.kind)
                    return
                  }
                  const el = view?.semantic[node.id]
                  if (el) onNodeDoubleClick(node.id, el.kind)
                }
          }
          onEdgeDoubleClick={
            printMode || !onEdgeDoubleClick
              ? undefined
              : (_e, edge) => {
                  const el = view?.semantic[edge.id]
                  if (el) onEdgeDoubleClick(edge.id, el.kind)
                }
          }
          onEdgeClick={
            printMode
              ? undefined
              : (e, edge) => {
                  // Keep the click from reaching the pane, which clears the selection.
                  e.stopPropagation()
                  onSelectArtifact(edge.id, { shift: e.shiftKey })
                }
          }
          onPaneClick={
            printMode
              ? undefined
              : () => {
                  if (suppressPortMarqueePaneClickRef.current) {
                    suppressPortMarqueePaneClickRef.current = false
                    return
                  }
                  setSelectedPortIds([])
                  onSelectArtifact(
                    selectionIdForPaneClick(view?.view.id ?? null),
                  )
                }
          }
          onSelectionChange={printMode ? undefined : handleSelectionChange}
          multiSelectionKeyCode="Shift"
          selectionKeyCode={portMoveMode ? null : 'Shift'}
          fitView={!printMode && !viewportCache.current.has(view.view.id)}
          fitViewOptions={diagramFitOptions(!!printMode)}
          onMove={
            printMode
              ? undefined
              : (_event, viewport) => {
                  viewportCache.current.set(view.view.id, {
                    x: viewport.x,
                    y: viewport.y,
                    zoom: viewport.zoom,
                  })
                }
          }
          minZoom={diagramZoomLimits(!!printMode).minZoom}
          maxZoom={diagramZoomLimits(!!printMode).maxZoom}
          nodesDraggable={!printMode && !portMoveMode}
          nodesConnectable={!printMode && isStructure && !portMoveMode}
          elementsSelectable={!printMode}
          elevateEdgesOnSelect
          nodesFocusable={!printMode}
          edgesFocusable={!printMode}
          panOnDrag={!printMode && !portMoveMode}
          zoomOnScroll={!printMode}
          zoomOnPinch={!printMode}
          zoomOnDoubleClick={!printMode}
          preventScrolling={!printMode}
          connectionMode={ConnectionMode.Loose}
          connectionLineType={connectionLineType}
          proOptions={{ hideAttribution: true }}
        >
          <EdgeMarkerDefs />
          <ViewportApiBridge apiRef={viewportApiRef} />
          <PortMarqueeLayer
            enabled={portMarqueeEnabled}
            nodesRef={nodesRef}
            onPortsBoxed={handlePortsBoxed}
            suppressPaneClickRef={suppressPortMarqueePaneClickRef}
          />
          <FitViewOnViewKey
            viewKey={viewKey}
            layoutEpoch={layoutEpoch}
            printMode={printMode}
            viewportCache={viewportCache}
            onReady={printMode ? onPrintReady : onDiagramReady}
          />
          {!printMode && portMoveMode && <PortGrabLayer />}
          {!printMode && !captureLight && <Background gap={18} size={1} />}
          {!printMode && !captureLight && <Controls />}
          {!printMode && !captureLight && <MiniMap pannable zoomable />}
        </ReactFlow>
        </DisplayedRoutesContext.Provider>
      </div>
      <AutoLayoutDialog
        open={autoLayoutOpen}
        initial={autoLayoutDialogInitial}
        busy={autoLayoutBusy}
        onCancel={() => {
          if (!autoLayoutBusy) setAutoLayoutOpen(false)
        }}
        onConfirm={(d) => {
          pushVizHistory()
          void applyAutoLayout(d)
        }}
      />
    </div>
  )
}

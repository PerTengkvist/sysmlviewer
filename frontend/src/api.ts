export type ArtifactKind =
  | 'package'
  | 'part'
  | 'port'
  | 'connection'
  | 'dependency'
  | 'allocation'
  | 'binding'
  | 'flow'
  | 'specialization'
  | 'subsetting'
  | 'redefinition'
  | 'view'
  | 'attribute'
  | 'interaction'
  | 'occurrence'
  | 'eventOccurrence'
  | 'lifeline'
  | 'message'
  | 'state'
  | 'transition'
  | 'action'
  | 'succession'
  | 'requirement'
  | 'useCase'
  | 'case'
  | 'actor'
  | 'include'
  | 'interface'
  | 'satisfy'
export type RoutingType = 'angular' | 'direct' | 'spline'
export type PortSide = 'left' | 'right' | 'top' | 'bottom'
export type DiagramMode =
  | 'whitebox'
  | 'structure'
  | 'sequence'
  | 'state'
  | 'actionFlow'
  | 'tree'
  | 'allocation'
  | 'requirementTable'
  | 'useCase'
  | 'realizationMatrix'
  | 'realizationChain'
  | 'useCaseRealization'

export interface SemanticElement {
  id: string
  kind: ArtifactKind
  name: string
  parentId: string | null
  typeRef: string | null
  /** Id of the definition `typeRef` resolves to. Absent when it does not resolve. */
  typeTargetId?: string | null
  sourceId: string | null
  targetId: string | null
  exposeRef?: string | null
  defaultValue?: string | null
  multiplicity?: string | null
  /** True for `ref part` (non-composite reference feature). */
  isReference?: boolean | null
  /**
   * True for a definition: a `view def` (a kind of view, not a diagram itself)
   * or a `part def`. Absent for usages.
   */
  isDefinition?: boolean
  /** True for an `abstract` declaration, e.g. `abstract part def FunctionNode`. Absent when false. */
  isAbstract?: boolean
  /** For `perform <ref>;`: the element the reference resolves to. Absent when unresolved. */
  performTargetId?: string
  /** Prefix metadata keywords from `#Mount dependency …`. */
  metadataKeywords?: string[] | null
  /** Documentation body from SysML `doc` block comment. */
  documentation?: string | null
  /** Short name from `<'R-01'>` on a declaration. */
  shortId?: string | null
  /**
   * Message in an `occurrence def`: the `event occurrence` its source / target
   * end names (`from a.sent to b.received`). Absent for an end without event
   * and for legacy `interaction` messages.
   */
  sourceEventId?: string | null
  targetEventId?: string | null
  /** Succession: the guard of a branch out of a decide (`if g then x;`), as written. */
  guard?: string | null
  /** Succession: the `else x;` branch out of a decide. Absent when false. */
  isElse?: boolean
  /** Transition: what follows `accept`, as written (`SwitchPressed`). */
  trigger?: string | null
  /** Transition: what follows `do`, without a leading `action` (`beep`). */
  effect?: string | null
  children: string[]
  fileId: string | null
}

export type LineStyle = 'solid' | 'dashed' | 'dotted'
export type EdgeMarker =
  | 'arrow'
  | 'openArrow'
  | 'triangle'
  | 'hollowTriangle'
  | 'hollowDiamond'
  | 'filledDiamond'
  | 'none'

export interface ElementStyleMode {
  backgroundColor?: string | null
  lineColor?: string | null
  textColor?: string | null
  lineThickness?: number | null
  lineStyle?: LineStyle | null
  markerEnd?: EdgeMarker | null
  markerStart?: EdgeMarker | null
  /** When false, header uses default fill. Missing/true = apply backgroundColor. */
  backgroundHeader?: boolean | null
  /** When false, body uses default fill. Missing/true = apply backgroundColor. */
  backgroundBody?: boolean | null
}

export interface ElementStyle {
  light?: ElementStyleMode | null
  dark?: ElementStyleMode | null
}

export interface Waypoint {
  x: number
  y: number
  /** When true, redraw/autoroute must keep this point. */
  locked?: boolean
}

export interface BoundaryAnchor {
  id: string
  side: PortSide
  offset: number
}

export interface VisualizationNode {
  artifactId: string
  /** Absent in a realizationChain view until the view has saved a position. */
  x: number
  y: number
  width: number
  height: number
  symbolRef: string
  side: PortSide | null
  offset: number | null
  style?: ElementStyle | null
  /** Use-case and requirement connection points, stored per view. */
  anchors?: BoundaryAnchor[] | null
  /** When true, the artifact cannot be moved or edited in this diagram. */
  editLocked?: boolean
  /** A port name's distance from its default place. Absent is the default place. */
  labelOffset?: { x: number; y: number } | null
}

export interface VisualizationEdge {
  artifactId: string
  routing: RoutingType
  waypoints: Waypoint[]
  labelOffset?: { x: number; y: number } | null
  style?: ElementStyle | null
  sourceSide?: PortSide | null
  sourceOffset?: number | null
  targetSide?: PortSide | null
  targetOffset?: number | null
  sourceAnchorId?: string | null
  targetAnchorId?: string | null
  /** When true, the connection cannot be edited in this diagram. */
  editLocked?: boolean
}

export interface SysmlFile {
  id: string
  name: string
  content: string
  warnings: string[]
  sourcePath?: string | null
  path?: string | null
}

export interface ViewDef {
  id: string
  name: string
  rootArtifactId: string
  parentViewId: string | null
  typeRef?: string | null
}

export interface Project {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  files: SysmlFile[]
  semantic: Record<string, SemanticElement>
  visualization: {
    nodes: Record<string, VisualizationNode>
    edges: Record<string, VisualizationEdge>
  }
  views: ViewDef[]
  sheet?: {
    titleBlock: {
      title: string
      createdBy: string
      editedBy: string
      version: string
      lastUpdated: string
      drawingId: string
      position: 'top-left' | 'top-right' | 'bottom-right' | 'bottom-left'
    } | null
    frame: {
      paper: 'A4' | 'A3'
      orientation: 'landscape' | 'portrait'
      visible: boolean
    } | null
  }
  /** Per-view geometry overlays (nodes and connection routing). */
  viewLayouts?: Record<
    string,
    {
      nodes: Record<
        string,
        Partial<Pick<VisualizationNode, 'x' | 'y' | 'width' | 'height'>>
      >
      edges?: Record<
        string,
        Partial<
          Pick<VisualizationEdge, 'routing' | 'waypoints' | 'labelOffset'>
        >
      >
    }
  >
}

export interface ProjectSummary {
  id: string
  name: string
  updatedAt: string
}

export interface ExampleProject {
  id: string
  name: string
  folder: string
  projectFile: string
}

export interface SessionPayload {
  workspaceRoot: string | null
  project: Project | null
}

export type IconLibraryInfo = {
  id: string
  label: string
  prefix: string
  description: string
  styleKey: string
  styles: string[]
  enabled: boolean
  style: string
}

export type IconLibrariesPayload = {
  workspaceRoot: string | null
  libraries: IconLibraryInfo[]
}

export type ViewFilterMatchField = 'name' | 'stereotype' | 'type' | 'any'

export type ViewFilterMode = 'exclude' | 'include'

export interface ViewFilterRow {
  id: string
  kind: string
  /** Missing means exclude (hide what matches). */
  mode?: ViewFilterMode
  /** Which property the pattern matches. Missing means name. */
  matchField?: ViewFilterMatchField
  namePattern: string
  enabled: boolean
}

export type PlacementRule =
  | 'bottom'
  | 'below'
  | 'rightmost'
  | 'to the right of'
  | 'leftmost'
  | 'to the left of'
  | 'beside'
  | 'above'
  | 'top'
  /** Subject belongs to a named layer (peerKind 'layer', peerNamePattern = layer name). */
  | 'belong to'

export type LayerDirection =
  | 'top-down'
  | 'bottom-up'
  | 'left-right'
  | 'right-left'

export interface LayerDef {
  id: string
  /** Display name; defaults to the layer's ordinal (1-based) when empty. */
  name: string
}

/**
 * One layered-layout scope: the children of every part whose name matches
 * `scopePattern` are arranged in these layers. Pattern `*` is the view
 * boundary (top-level parts).
 */
export interface LayeredScope {
  id: string
  scopePattern: string
  direction: LayerDirection
  layers: LayerDef[]
}

/** Per-view "Layered layout" configuration (Layout Rules dialog). */
export interface LayeredLayoutConfig {
  enabled: boolean
  scopes: LayeredScope[]
}

/** What a Layout Rules scope arranges: the whole diagram or one container. */
export type LayoutScopeTarget = { kind: 'diagram' } | { kind: 'element'; id: string }

/**
 * One tab of the Layout Rules dialog. Its rules and layers arrange the
 * direct children of the target (the top level for the whole diagram).
 */
export interface LayoutScope {
  id: string
  target: LayoutScopeTarget
  /** Off: the scope is kept but AutoLayout and Apply ignore it. */
  enabled: boolean
  layering: { enabled: boolean; direction: LayerDirection; layers: LayerDef[] }
  rules: LayoutRuleRow[]
}

export interface LayoutRuleRow {
  id: string
  kind: string
  namePattern: string
  placement: PlacementRule | string
  peerKind: string | null
  peerNamePattern: string | null
}

/** Which edges AutoLayout uses to place nodes. */
/** Per-view sequence diagram layout: only what the user changed. */
export type SequenceLayout = {
  /** Lifeline ids, left to right. */
  order?: string[]
  /** Header width per lifeline id, in px. */
  widths?: Record<string, number>
}

/** Per-view realization matrix choice: what the rows and the columns list. */
export type RealizationMatrixLayout = {
  rows?: 'useCases' | 'steps'
  columns?: 'nodes' | 'parts'
}

export type AutoLayoutEdgeKinds = {
  connections: boolean
  bindings: boolean
  relations: boolean
}

export type ExposeKind = 'member' | 'members' | 'recursive' | 'membersRecursive'

/** Column of an element in a realizationChain view. */
export type ChainRole = 'useCase' | 'function' | 'node' | 'part'

export interface ChainEdge {
  source: string
  target: string
  kind: 'refine' | 'owns' | 'allocate'
  precision: 'step' | 'coarse' | 'explicit'
  /** The link is inherited through `include` (a composite use case). */
  viaInclude: boolean
  /** A function that refines the use case stands for its nodes and parts ("through its function"). */
  projected: boolean
}

/** Unambiguous header labels of a realization matrix, by element id (decision B11). */
export interface MatrixLabels {
  rows: Record<string, string>
  nodes: Record<string, string>
  parts: Record<string, string>
  functions: Record<string, string>
}

/** What the lanes of a useCaseRealization view stand for. */
export type RealizationLaneMode = 'blackbox' | 'whitebox' | 'logical'

/**
 * Per-view layout of a useCaseRealization view: only what the user changed. The nodes are
 * placed by the client; the lane order (per mode) and widths are all that is saved.
 */
export type UseCaseRealizationLayout = {
  lanes?: RealizationLaneMode
  /** Lane ids, left to right, per mode. */
  order?: Partial<Record<RealizationLaneMode, string[]>>
  /** Width per lane id, in px. */
  widths?: Record<string, number>
}

/** The realization of the use case of a useCaseRealization view (read, never derived). */
export interface UseCaseFlowRealization {
  useCaseId: string
  /** The use case's `subject` part, when it has one. */
  subject: string | null
  /** The use case has step links (opt-in), so an unrealized step is a finding. */
  inScope: boolean
  /** Actors that perform steps, in declaration order. */
  actors: string[]
  /** Step -> the actor that performs it. */
  actorSteps: Record<string, string>
  /** Steps no actor performs, in declaration order. */
  systemSteps: string[]
  unrealizedSteps: string[]
  /** System step -> the flows or function steps that realize it coarsely. */
  coarseSteps: Record<string, string[]>
  /** System step -> the function steps that realize it. */
  stepRealizers: Record<string, string[]>
  /** Function step | flow -> the function nodes that perform it. */
  realizerNodes: Record<string, string[]>
  /** Function step | flow -> the function that owns its flow. */
  realizerFunctions: Record<string, string>
  /** Function node -> the functions it is realized through. */
  nodeFunctions: Record<string, string[]>
  /** Function node -> its function, for the nodes a function that refines the use case as a whole stands for. */
  functionNodes: Record<string, string>
  /** Logical part -> function, for the parts of those nodes that the use case reaches no other way. */
  functionParts: Record<string, string>
  /** Function node -> precision, for the nodes a `#refine` from the node itself gives the use case, no step reaching them. */
  explicitNodes: Record<string, RealizationPrecision>
  /** Logical part -> precision, for the parts the use case reaches without a step of its own. */
  explicitParts: Record<string, RealizationPrecision>
  /** Function node -> the included use cases it realizes, for the nodes the use case has only through `include` (never also explicit). */
  includedNodes: Record<string, string[]>
  /** Logical part -> the included use cases it realizes, for the parts the use case has only through `include`. */
  includedParts: Record<string, string[]>
  /** `perform X;` and `include use case X;` steps of a composite use case, in order. `viewId`: the view to open for the call (its activity view first), if the use case has one. */
  calls: { id: string; calledUseCaseId: string; viewId: string | null }[]
}

export interface ViewPayload {
  view: ViewDef
  /**
   * Every `expose` root of the view (inherited from its `view def` when it
   * has none). `view.rootArtifactId` is the first of them.
   */
  exposeRootIds?: string[]
  /**
   * Expose kind per exposed root: `member` (`expose P;`), `members`
   * (`P::*`), `recursive` (`P::**`) or `membersRecursive` (`P::*::**`).
   */
  exposeKinds?: Record<string, ExposeKind>
  /** True when a wildcard expose, not the diagram levels, sets the depth. */
  exposeControlsDepth?: boolean
  diagramMode?: DiagramMode
  hierarchicalLevels?: number
  /** Per-view override; null/undefined means inherit global Settings. */
  hierarchicalLevelsOverride?: number | null
  viewFilters?: ViewFilterRow[]
  /** Layout Rules scopes (dialog tabs); [] when none. */
  layoutScopes?: LayoutScope[]
  /** AutoLayout "Place by" choice saved for this view; null when never set. */
  autoLayoutEdgeKinds?: AutoLayoutEdgeKinds | null
  /** Sequence diagrams: saved lifeline order / header widths; null when never set. */
  sequenceLayout?: SequenceLayout | null
  /** Realization matrix: saved rows / columns choice; null when never set. */
  realizationMatrix?: RealizationMatrixLayout | null
  /** realizationMatrix only: the realization of the exposed use cases. */
  realization?: Realization
  /** realizationMatrix only: every function node of the model, with its owning function. */
  matrixColumns?: { nodes: MatrixNodeColumn[] }
  /** realizationMatrix only: unambiguous labels of rows, node and part columns and functions. */
  matrixLabels?: MatrixLabels
  /** useCaseRealization only: the use case's realization, as derived by the backend. */
  flowRealization?: UseCaseFlowRealization
  /** useCaseRealization only: function node -> the logical parts it is allocated to. */
  laneTargets?: Record<string, string[]>
  /** useCaseRealization only: unambiguous labels of actors, nodes, parts, functions and steps. */
  realizationLabels?: Record<string, string>
  /** useCaseRealization only: saved lane mode, order and widths; null when never set. */
  useCaseRealizationLayout?: UseCaseRealizationLayout | null
  modeError?: string | null
  /**
   * actionFlow only: the parts that perform each step (`perform flow.step;`
   * in a part), by action id. The parts are in `semantic` for their names.
   */
  performers?: Record<string, string[]>
  /**
   * actionFlow only: true when the positions come from the view's own layout
   * (views/<name>.json), false when they are project defaults.
   */
  hasViewLayout?: boolean
  /** realizationChain only: the column of each element, from the realization. */
  chainRoles?: Record<string, ChainRole>
  /** realizationChain only: the links between the columns. */
  chainEdges?: ChainEdge[]
  /** realizationChain only: unambiguous label per element. */
  chainLabels?: Record<string, string>
  semantic: Record<string, SemanticElement>
  visualization: {
    nodes: Record<string, VisualizationNode>
    edges: Record<string, VisualizationEdge>
  }
  subdiagrams: { viewId: string; name: string }[]
  menus: Record<string, { viewId: string; name: string }[]>
}

export type EventLevel = 'info' | 'warning' | 'error'

export interface EventDetail {
  element: 'part' | 'port' | 'connection' | 'binding'
  id: string
  name: string
  field: string
  canvas: unknown
  saved: unknown
  source: 'disk' | 'served' | 'restored'
}

export interface EventRecord {
  seq: number
  ts: string
  level: EventLevel
  code: string
  viewId: string | null
  viewName: string | null
  message: string
  details: EventDetail[]
}

export type EdgeGeometry = Partial<
  Pick<
    VisualizationEdge,
    | 'routing'
    | 'waypoints'
    | 'labelOffset'
    | 'sourceSide'
    | 'sourceOffset'
    | 'targetSide'
    | 'targetOffset'
    | 'sourceAnchorId'
    | 'targetAnchorId'
  >
>

export interface ViewSnapshot {
  parts: Record<
    string,
    { x: number; y: number; width?: number; height?: number }
  >
  ports: Record<
    string,
    { side: PortSide; offset: number; labelOffset: { x: number; y: number } }
  >
  edges: Record<string, EdgeGeometry>
}

export interface ViewSnapshotRequest extends ViewSnapshot {
  structureNotation?: 'sysmlv2' | 'arcadia'
  levels?: number
  /** `restore` marks the automatic check after a view opens. */
  trigger?: 'restore'
}

export interface SaveSnapshotResult {
  status: 'confirmed' | 'mismatch' | 'skipped'
  mismatches: EventDetail[]
  events: EventRecord[]
}

export interface ClientEvent {
  message: string
  level?: 'warning' | 'error'
  viewId?: string | null
  viewName?: string | null
}

/** One element in a dependency tree (`GET …/dependency-tree/{id}`). */
export interface DependencyTreeNode {
  id: string
  name: string
  kind: ArtifactKind
  shortId?: string | null
  /** The relation element of the branch; null for ownership and typing. */
  relationId: string | null
  /** «refine», «satisfy», «owns», «typed by», … ; null on the root. */
  label: string | null
  /** Up chain only: other candidates at this level that were not followed. */
  alternatives: number
  /** Already shown elsewhere in the tree; not expanded again. */
  repeated: boolean
  /** Children cut off by the depth or node limit. */
  truncated: boolean
  children: DependencyTreeNode[]
}

export interface DependencyTree {
  root: { id: string; name: string; kind: ArtifactKind; shortId?: string | null }
  /** Most abstract first; each entry's label is the edge to the one below. */
  up: DependencyTreeNode[]
  /** The root with its branches. */
  down: DependencyTreeNode
  truncated: boolean
}

/** Strength of a realization link: a step refines a step, a flow or use case is coarser. */
export type RealizationPrecision = 'step' | 'coarse' | 'explicit'

export interface RealizationLink {
  refineId: string
  /** Function step | flow | function | function node. */
  sourceId: string
  /** Use case step | use case. */
  targetId: string
  precision: RealizationPrecision
}

/** What realizes one use case; ids map to the best precision. */
export interface UseCaseRealization {
  functions: Record<string, RealizationPrecision>
  nodes: Record<string, RealizationPrecision>
  parts: Record<string, RealizationPrecision>
  /** Ids reached only through `include`. */
  viaInclude: string[]
  /** Ids a `#refine` declares directly on this use case. */
  declared: string[]
  /** id -> the `#refine` that gave its precision. */
  origin: Record<string, string>
  /** Function node -> the functions it is realized through; empty for a node that refines the use case itself. */
  nodeFunctions: Record<string, string[]>
  /**
   * Function node -> function, for a function that refines the use case while none of its
   * nodes serves it itself: the function stands for all its nodes.
   */
  functionNodes: Record<string, string>
  /** Logical part -> function: the parts of those nodes that the use case does not reach otherwise. */
  functionParts: Record<string, string>
}

export interface RealizationFinding {
  code: string
  elementId: string
  message: string
  /** The use case the finding is about; null for a finding about a link or a function step. */
  useCaseId: string | null
}

/** `GET /projects/{id}/realization`. */
export interface Realization {
  links: RealizationLink[]
  /** use case -> { step: actor }. */
  actorSteps: Record<string, Record<string, string>>
  systemSteps: Record<string, string[]>
  /** Use case step -> function steps that realize it. */
  stepRealizers: Record<string, string[]>
  /** Use case (step) -> flows or function steps that realize it coarsely. */
  coarseRealizers: Record<string, string[]>
  /** Function step | flow -> the function nodes that perform its steps. */
  realizerNodes: Record<string, string[]>
  /** Function node -> its `allocate` targets (logical parts). */
  nodeParts: Record<string, string[]>
  useCases: Record<string, UseCaseRealization>
  inScope: string[]
  findings: RealizationFinding[]
}

/** A function node column of the realization matrix. */
export interface MatrixNodeColumn {
  id: string
  /** The function part that owns the node; null when none does. */
  functionId: string | null
}

const BASE = '/api'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, init)
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || res.statusText)
  }
  return res.json() as Promise<T>
}

export const api = {
  getSession: () => request<SessionPayload>('/session'),
  createSession: (name: string, folder: string) =>
    request<SessionPayload>('/session/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, folder }),
    }),
  openSession: (body: { folder?: string; projectFile?: string }) =>
    request<SessionPayload>('/session/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  browsePath: (kind: 'folder' | 'file') =>
    request<{ path: string | null }>('/session/browse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind }),
    }),
  listExampleProjects: () => request<ExampleProject[]>('/session/example-projects'),
  listTutorials: () =>
    request<{ id: string; title: string; filename: string }[]>('/tutorials'),
  getTutorial: (id: string) =>
    request<{ id: string; content: string }>(`/tutorials/${encodeURIComponent(id)}`),
  getViewHistory: (sessionId: string) =>
    request<{ lastViewId: string | null; previous: string[] }>(
      `/session/view-history/${encodeURIComponent(sessionId)}`,
    ),
  recordViewHistory: (sessionId: string, viewId: string) =>
    request<{ lastViewId: string | null; previous: string[] }>(
      '/session/view-history/record',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, viewId }),
      },
    ),
  backViewHistory: (sessionId: string) =>
    request<{ lastViewId: string | null; previous: string[]; viewId: string | null }>(
      '/session/view-history/back',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      },
    ),
  listProjects: () => request<ProjectSummary[]>('/projects'),
  createProject: (name: string, folder?: string) =>
    request<Project>('/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, ...(folder ? { folder } : {}) }),
    }),
  getProject: (id: string) => request<Project>(`/projects/${id}`),
  deleteProject: (id: string) =>
    request<{ ok: boolean }>(`/projects/${id}`, {
      method: 'DELETE',
    }),
  saveProject: (id: string, body: { name?: string; visualization?: Project['visualization'] }) =>
    request<Project>(`/projects/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  addFileByPath: (projectId: string, path: string, content?: string) =>
    request<Project>(`/projects/${projectId}/files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, ...(content != null ? { content } : {}) }),
    }),
  refreshFile: (projectId: string, fileId: string) =>
    request<Project>(
      `/projects/${projectId}/files/refresh/${fileId.split('/').map(encodeURIComponent).join('/')}`,
      {
        method: 'POST',
      },
    ),
  putTitleBlock: (
    projectId: string,
    body: NonNullable<NonNullable<Project['sheet']>['titleBlock']>,
  ) =>
    request<Project>(`/projects/${projectId}/sheet/title-block`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  deleteTitleBlock: (projectId: string) =>
    request<Project>(`/projects/${projectId}/sheet/title-block`, {
      method: 'DELETE',
    }),
  putFrame: (
    projectId: string,
    body: NonNullable<NonNullable<Project['sheet']>['frame']>,
  ) =>
    request<Project>(`/projects/${projectId}/sheet/frame`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  deleteFrame: (projectId: string) =>
    request<Project>(`/projects/${projectId}/sheet/frame`, {
      method: 'DELETE',
    }),
  patchVisualization: (
    projectId: string,
    patch: {
      nodes?: Record<string, Partial<VisualizationNode>>
      edges?: Record<string, Partial<VisualizationEdge>>
      viewId?: string
      structureNotation?: 'sysmlv2' | 'arcadia'
      /** null clears per-view override; omit to leave unchanged. */
      hierarchicalLevelsOverride?: number | null
      /** Replaces the whole list when present. */
      viewFilters?: ViewFilterRow[]
      /** Layout Rules scopes; replaces the list when present. */
      layoutScopes?: LayoutScope[]
      /** AutoLayout "Place by" choice; null clears. */
      autoLayoutEdgeKinds?: AutoLayoutEdgeKinds | null
      /** Sequence lifeline order / widths; null clears. */
      sequenceLayout?: SequenceLayout | null
      /** Realization matrix rows / columns choice; null clears. */
      realizationMatrix?: RealizationMatrixLayout | null
      /** Lane mode / order / widths of a useCaseRealization view; null clears. */
      useCaseRealizationLayout?: UseCaseRealizationLayout | null
    },
  ) =>
    request<Project>(`/projects/${projectId}/visualization`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  getView: (
    projectId: string,
    viewId: string,
    levels = 2,
    structureNotation: 'sysmlv2' | 'arcadia' = 'sysmlv2',
  ) =>
    request<ViewPayload>(
      `/projects/${projectId}/views/${encodeURIComponent(viewId)}?levels=${levels}&notation=${structureNotation}`,
    ),
  saveViewSnapshot: (
    projectId: string,
    viewId: string,
    snapshot: ViewSnapshotRequest,
  ) =>
    request<SaveSnapshotResult>(
      `/projects/${projectId}/views/${encodeURIComponent(viewId)}/save-snapshot`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshot),
      },
    ),
  compareView: (
    projectId: string,
    viewId: string,
    snapshot: ViewSnapshotRequest,
  ) =>
    request<SaveSnapshotResult>(
      `/projects/${projectId}/views/${encodeURIComponent(viewId)}/compare`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshot),
      },
    ),
  getEvents: (projectId: string, after = 0) =>
    request<{ events: EventRecord[] }>(
      `/projects/${projectId}/events?after=${after}`,
    ),
  postClientEvent: (projectId: string, event: ClientEvent) =>
    request<EventRecord>(`/projects/${projectId}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    }),
  exportView: (projectId: string, viewId: string, path?: string) =>
    request<{ path: string | null }>(
      `/projects/${projectId}/views/${encodeURIComponent(viewId)}/export`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(path ? { path } : {}),
      },
    ),
  addConnection: (
    projectId: string,
    body: { sourceId: string; targetId: string; name?: string },
  ) =>
    request<Project>(`/projects/${projectId}/connections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  addPart: (projectId: string, body: { parentId: string; name?: string; typeRef?: string }) =>
    request<Project>(`/projects/${projectId}/parts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  addPort: (projectId: string, body: { parentId: string; name?: string }) =>
    request<Project>(`/projects/${projectId}/ports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  addAttribute: (projectId: string, body: { parentId: string; name?: string }) =>
    request<Project>(`/projects/${projectId}/attributes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  addView: (
    projectId: string,
    body: { parentId: string; name?: string; exposeRef?: string; typeRef?: string },
  ) =>
    request<Project>(`/projects/${projectId}/declared-views`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  renameArtifact: (projectId: string, artifactId: string, name: string) =>
    request<Project>(`/projects/${projectId}/semantic/${encodeURIComponent(artifactId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    }),
  patchArtifact: (
    projectId: string,
    artifactId: string,
    body: { name?: string; metadataKeywords?: string[] },
  ) =>
    request<Project>(`/projects/${projectId}/semantic/${encodeURIComponent(artifactId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  deleteArtifact: (projectId: string, artifactId: string) =>
    request<Project>(`/projects/${projectId}/semantic/${encodeURIComponent(artifactId)}`, {
      method: 'DELETE',
    }),
  updateRelationEnds: (
    projectId: string,
    relationId: string,
    sourceId: string,
    targetId: string,
  ) =>
    request<Project>(`/projects/${projectId}/relations/${encodeURIComponent(relationId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceId, targetId }),
    }),
  renameFile: (
    projectId: string,
    fileId: string,
    body: { name?: string; path?: string; sourcePath?: string | null },
  ) =>
    request<Project>(
      `/projects/${projectId}/files/item/${fileId.split('/').map(encodeURIComponent).join('/')}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    ),
  deleteFile: (projectId: string, fileId: string) =>
    request<Project>(
      `/projects/${projectId}/files/item/${fileId.split('/').map(encodeURIComponent).join('/')}`,
      {
        method: 'DELETE',
      },
    ),
  listDocumentation: (projectId: string) =>
    request<{ paths: string[] }>(`/projects/${projectId}/documentation`),
  getRealization: (projectId: string) =>
    request<Realization>(`/projects/${projectId}/realization`),
  getDependencyTree: (projectId: string, artifactId: string) =>
    request<DependencyTree>(
      `/projects/${projectId}/dependency-tree/${encodeURIComponent(artifactId)}`,
    ),
  fetchDocumentation: (projectId: string, docPath: string) =>
    request<{ path: string; content: string }>(
      `/projects/${projectId}/documentation/${docPath.split('/').map(encodeURIComponent).join('/')}`,
    ),
  getIconLibraries: () => request<IconLibrariesPayload>('/icon-libraries'),
  putIconLibraries: (
    libraries: Record<string, { enabled?: boolean; style?: string }>,
  ) =>
    request<IconLibrariesPayload>('/icon-libraries', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ libraries }),
    }),
}


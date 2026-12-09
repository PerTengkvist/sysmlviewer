import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createChoiceSaver } from './features/diagram/modes/realization/choiceSaver'
import { choiceTarget } from './features/diagram/modes/realization/choiceTarget'
import {
  api,
  type ElementStyle,
  type ExampleProject,
  type PortSide,
  type Project,
  type Realization,
  type RoutingType,
  type ViewPayload,
  type VisualizationEdge,
  type VisualizationNode,
} from './api'
import { createRealizationLoader } from './features/details/realizationLoader'
import { DiagramCanvas, type DiagramCanvasApi } from './features/diagram/DiagramCanvas'
import { EventsDrawer } from './features/events/EventsDrawer'
import { useEventLog } from './features/events/useEventLog'
import { createPendingWrites } from './features/save/pendingWrites'
import { createLatestRequest } from './features/save/latestRequest'
import { createRestoreCheck } from './features/save/restoreCheck'
import { neverReachedBackend, runSave } from './features/save/saveWorkflow'
import { lockTargets } from './features/diagram/editLock'
import { nextSelection, selectionFromFlow } from './features/diagram/selection'
import { RightSidebar } from './features/details/RightSidebar'
import type { DetailsPanelProps } from './features/details/DetailsPanel'
import { ElementDialog } from './features/details/ElementDialog'
import {
  loadElementDialogSize,
  saveElementDialogSize,
  type ElementDialogSize,
} from './features/details/elementDialogState'
import {
  diagramDoubleClickAction,
  relatedDetailsAction,
} from './features/diagram/nodeDoubleClick'
import { LeftSidebar, type LeftTab } from './features/files/LeftSidebar'
import { MarkdownCanvas } from './features/docs/MarkdownCanvas'
import { MarkdownDialog } from './features/docs/MarkdownDialog'
import {
  loadMarkdownDialogSize,
  saveMarkdownDialogSize,
  type MarkdownDialogSize,
} from './features/docs/markdownDialogState'
import { TutorialMarkdown } from './features/docs/TutorialMarkdown'
import { WorkspaceLayout } from './features/layout/WorkspaceLayout'
import { WorkspaceLabel } from './features/layout/WorkspaceLabel'
import { applyLayoutChange } from './features/layout/rightPanelState'
import { WorkspaceDialog } from './features/files/WorkspaceDialog'
import { normalizeRelSysmlPath } from './features/files/workspacePaths'
import { PrintDialog } from './features/print/PrintDialog'
import { PrintSheet } from './features/print/PrintSheet'
import { buildPrintPages, type PrintPage } from './features/print/printLayout'
import { docPathForArtifact } from './features/docs/docPath'
import { SheetDialog } from './features/sheet/SheetDialog'
import { normalizeSheet, type ProjectSheet } from './features/sheet/sheet'
import { SettingsDialog } from './features/settings/SettingsDialog'
import {
  applyTheme,
  loadSettings,
  saveSettings,
  type AppSettings,
} from './settings'
import { structureNotationForPatch } from './features/diagram/structureNotationForPatch'
import { clampPartSize } from './features/diagram/partSizeLimits'
import { clampPortOffset } from './features/diagram/layout/portPlacement'
import { copyStyle } from './features/diagram/formatPainter'
import { getBrowserSessionId } from './features/session/browserSessionId'
import {
  openTargetDecision,
  viewIdFromLocationSearch,
  viewWindowUrl,
} from './features/diagram/openTarget'
import { UseCaseFlowDialog } from './features/diagram/modes/useCase/UseCaseFlowDialog'
import { DependencyTreeDialog } from './features/dependencyTree/DependencyTreeDialog'
import { CanvasTabBar } from './features/tabs/CanvasTabBar'
import { packageDiagramId } from './features/files/viewTreeRole'
import {
  activateTab,
  activeTab,
  closeTab,
  emptyTabs,
  openDiagramNewTab,
  openDiagramSameTab,
  openMarkdownNewTab,
  openTutorialNewTab,
  type CanvasTabsState,
} from './features/tabs/canvasTabs'
import { fittedPartMinimum } from './features/diagram/modes/structure/buildStructureGraph'

type CanvasMode =
  | { type: 'diagram' }
  | { type: 'text'; fileId: string }
  | { type: 'markdown'; docPath: string }
  | { type: 'tutorial'; tutorialId: string; title: string }

type TutorialItem = { id: string; title: string; filename: string }

type PaintMode = {
  style: ElementStyle
  sourceKind: string
}

const SETTLE_DELAY_MS = 50

export default function App() {
  const [workspaceRoot, setWorkspaceRoot] = useState<string | null>(null)
  const [exampleProjects, setExampleProjects] = useState<ExampleProject[]>([])
  const [tutorials, setTutorials] = useState<TutorialItem[]>([])
  const [project, setProject] = useState<Project | null>(null)
  const [leftTab, setLeftTab] = useState<LeftTab>('files')
  const [locateInModel, setLocateInModel] = useState<{
    artifactId: string
    seq: number
  } | null>(null)
  const [activeViewId, setActiveViewId] = useState<string | null>(null)
  const [canvasTabs, setCanvasTabs] = useState<CanvasTabsState>(emptyTabs())
  const [openMenu, setOpenMenu] = useState<{
    viewId: string
    x: number
    y: number
  } | null>(null)
  const [useCaseDialogId, setUseCaseDialogId] = useState<string | null>(null)
  const [elementDialogId, setElementDialogId] = useState<string | null>(null)
  const [elementDialogSize, setElementDialogSize] = useState<ElementDialogSize>(
    () => loadElementDialogSize(),
  )
  const onElementDialogSize = useCallback((next: ElementDialogSize) => {
    setElementDialogSize(next)
    saveElementDialogSize(next)
  }, [])
  const closeElementDialog = useCallback(() => setElementDialogId(null), [])
  const [dependencyTreeId, setDependencyTreeId] = useState<string | null>(null)
  /** One dialog at a time: the tree replaces the element / use case dialog. */
  const openDependencyTree = useCallback((artifactId: string) => {
    setElementDialogId(null)
    setUseCaseDialogId(null)
    setDependencyTreeId(artifactId)
  }, [])
  const closeDependencyTree = useCallback(() => setDependencyTreeId(null), [])
  const [markdownDialogPath, setMarkdownDialogPath] = useState<string | null>(
    null,
  )
  const [markdownDialogSize, setMarkdownDialogSize] =
    useState<MarkdownDialogSize>(() => loadMarkdownDialogSize())
  const onMarkdownDialogSize = useCallback((next: MarkdownDialogSize) => {
    setMarkdownDialogSize(next)
    saveMarkdownDialogSize(next)
  }, [])
  const openMarkdownDialog = useCallback((docPath: string) => {
    setMarkdownDialogPath(docPath)
  }, [])
  const closeMarkdownDialog = useCallback(() => setMarkdownDialogPath(null), [])
  const [viewPayload, setViewPayload] = useState<ViewPayload | null>(null)
  const [diagramEpoch, setDiagramEpoch] = useState(0)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [primaryId, setPrimaryId] = useState<string | null>(null)
  const selectedId = primaryId
  const setSelectedId = (id: string | null) => {
    if (id == null) {
      setSelectedIds([])
      setPrimaryId(null)
      return
    }
    setSelectedIds([id])
    setPrimaryId(id)
  }
  const [paintMode, setPaintMode] = useState<PaintMode | null>(null)
  const [canvasMode, setCanvasMode] = useState<CanvasMode>({ type: 'diagram' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings())
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [workspaceDialog, setWorkspaceDialog] = useState<'new' | 'open' | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  const [printPages, setPrintPages] = useState<PrintPage[] | null>(null)
  const [printReadyIds, setPrintReadyIds] = useState<Set<string>>(() => new Set())
  const [printPreparing, setPrintPreparing] = useState(false)
  const [autorouteRequest, setAutorouteRequest] = useState<{
    connectionId: string
    seq: number
  } | null>(null)
  const [geometryRequest, setGeometryRequest] = useState<{
    nodes: Record<string, Partial<VisualizationNode>>
    seq: number
  } | null>(null)
  const [docPaths, setDocPaths] = useState<string[]>([])
  const [realization, setRealization] = useState<Realization | null>(null)
  const canvasApiRef = useRef<DiagramCanvasApi | null>(null)
  const pendingWrites = useRef(createPendingWrites()).current
  const eventLog = useEventLog(project?.id ?? null)
  const projectRef = useRef(project)
  projectRef.current = project
  /** Open the dialog of an element clicked in a relations / requirements list. */
  const openRelatedDetails = useCallback((artifactId: string) => {
    const kind = projectRef.current?.semantic[artifactId]?.kind
    if (relatedDetailsAction(kind) === 'use-case-flow') {
      setElementDialogId(null)
      setUseCaseDialogId(artifactId)
    } else {
      setUseCaseDialogId(null)
      setElementDialogId(artifactId)
    }
  }, [])
  const viewPayloadRef = useRef(viewPayload)
  viewPayloadRef.current = viewPayload

  const latestViewRequest = useRef(createLatestRequest()).current
  const restoreCheck = useRef(createRestoreCheck()).current
  const reportEvent = eventLog.report
  const refreshEvents = eventLog.refresh
  const diagramEpochRef = useRef(diagramEpoch)
  diagramEpochRef.current = diagramEpoch

  const patchVisualization = useCallback(
    (...args: Parameters<typeof api.patchVisualization>) =>
      pendingWrites.track(
        api.patchVisualization(...args).catch((error: unknown) => {
          if (neverReachedBackend(error)) {
            void reportEvent({
              message: `Layout not saved: ${error}`,
              viewId: args[1].viewId,
            })
          }
          throw error
        }),
      ),
    [pendingWrites, reportEvent],
  )

  const settleLayoutWrites = useCallback(async () => {
    await pendingWrites.settled()
    // A port move queues its reroute two frames later, and React still has
    // to commit the last write. A timer also runs in a hidden tab.
    await new Promise((resolve) => setTimeout(resolve, SETTLE_DELAY_MS))
    await pendingWrites.settled()
  }, [pendingWrites])

  const structureNotation = structureNotationForPatch(
    settings.showDiagramDetails.structureNotation,
  )

  const applySession = useCallback(
    async (session: { workspaceRoot: string | null; project: Project | null }) => {
      setWorkspaceRoot(session.workspaceRoot)
      if (session.project) {
        setProject(session.project)
        setSelectedId(null)
        setLeftTab('views')
        let viewId: string | null = viewIdFromLocationSearch(
          window.location.search,
        )
        if (!viewId) {
          try {
            const hist = await api.getViewHistory(getBrowserSessionId())
            if (
              hist.lastViewId &&
              (session.project.views.some((v) => v.id === hist.lastViewId) ||
                hist.lastViewId.startsWith('artifact::'))
            ) {
              viewId = hist.lastViewId
            }
          } catch {
            /* fall through to default */
          }
        }
        if (!viewId) {
          const declared = session.project.views[0]
          if (declared) viewId = declared.id
          else {
            const pkg = Object.values(session.project.semantic).find(
              (e) => e.kind === 'package',
            )
            if (pkg) viewId = `artifact::${pkg.id}`
          }
        }
        if (viewId) {
          const payload = await api.getView(
            session.project.id,
            viewId,
            settings.showDiagramDetails.hierarchicalLevels,
            structureNotation,
          )
          setViewPayload(payload)
          setActiveViewId(viewId)
          setDiagramEpoch((n) => n + 1)
          setCanvasMode({ type: 'diagram' })
          setCanvasTabs(
            openDiagramSameTab(emptyTabs(), viewId, payload.view.name || viewId),
          )
        } else {
          setViewPayload(null)
          setActiveViewId(null)
          setCanvasTabs(emptyTabs())
        }
      } else {
        setProject(null)
        setViewPayload(null)
        setActiveViewId(null)
        setCanvasTabs(emptyTabs())
      }
    },
    [settings.showDiagramDetails.hierarchicalLevels, structureNotation],
  )

  useEffect(() => {
    api
      .getSession()
      .then((s) => applySession(s))
      .catch((e) => setError(String(e)))
  }, [applySession])

  useEffect(() => {
    api
      .listExampleProjects()
      .then(setExampleProjects)
      .catch(() => setExampleProjects([]))
  }, [])

  useEffect(() => {
    api
      .listTutorials()
      .then(setTutorials)
      .catch(() => setTutorials([]))
  }, [])

  useEffect(() => {
    applyTheme(settings.viewMode)
    saveSettings(settings)
  }, [settings])

  const levels = settings.showDiagramDetails.hierarchicalLevels
  const editorMode = settings.mode === 'editor'
  const sheet: ProjectSheet = normalizeSheet(project?.sheet)

  const loadView = useCallback(
    async (
      projectId: string,
      viewId: string,
      opts?: {
        recordHistory?: boolean
        newTab?: boolean
        title?: string
        syncTab?: boolean
      },
    ) => {
      const isCurrent = latestViewRequest.begin()
      const payload = await api.getView(
        projectId,
        viewId,
        levels,
        structureNotation,
      )
      if (!isCurrent()) return
      setViewPayload(payload)
      setActiveViewId(viewId)
      setDiagramEpoch((n) => n + 1)
      setCanvasMode({ type: 'diagram' })
      if (opts?.syncTab !== false) {
        const title = opts?.title || payload.view.name || viewId
        setCanvasTabs((prev) =>
          opts?.newTab
            ? openDiagramNewTab(prev, viewId, title)
            : openDiagramSameTab(prev, viewId, title),
        )
      }
      if (opts?.recordHistory !== false) {
        void api.recordViewHistory(getBrowserSessionId(), viewId).catch(() => {})
      }
    },
    [levels, structureNotation, latestViewRequest],
  )

  const goBackView = useCallback(async () => {
    if (!project) return
    try {
      const result = await api.backViewHistory(getBrowserSessionId())
      if (result.viewId) {
        await loadView(project.id, result.viewId, { recordHistory: false })
      }
    } catch (e) {
      setError(String(e))
    }
  }, [project, loadView])

  useEffect(() => {
    if (project && activeViewId) {
      void loadView(project.id, activeViewId)
    }
    // Reload when hierarchy depth or structure notation changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levels, structureNotation])

  useEffect(() => {
    if (!project) {
      setDocPaths([])
      return
    }
    let cancelled = false
    void api.listDocumentation(project.id).then((res) => {
      if (!cancelled) setDocPaths(res.paths)
    }).catch(() => {
      if (!cancelled) setDocPaths([])
    })
    return () => {
      cancelled = true
    }
  }, [project?.id, project?.updatedAt])

  const realizationLoader = useMemo(
    () => createRealizationLoader(api.getRealization, setRealization),
    [],
  )
  useEffect(() => {
    realizationLoader.update(project)
  }, [realizationLoader, project?.id, project?.semantic]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => realizationLoader.dispose(), [realizationLoader])

  const updateHorizontalLayout = useCallback((sizes: [number, number, number]) => {
    setSettings((prev) => {
      const state = applyLayoutChange(
        { collapsed: prev.rightPanelCollapsed, sizes: prev.horizontalPanelSizes },
        sizes,
      )
      if (
        state.collapsed === prev.rightPanelCollapsed &&
        state.sizes === prev.horizontalPanelSizes
      ) {
        return prev
      }
      const next = {
        ...prev,
        horizontalPanelSizes: state.sizes,
        rightPanelCollapsed: state.collapsed,
      }
      saveSettings(next)
      return next
    })
  }, [])

  const toggleRightPanel = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, rightPanelCollapsed: !prev.rightPanelCollapsed }
      saveSettings(next)
      return next
    })
  }, [])

  const updateRightLayout = useCallback((sizes: [number, number]) => {
    setSettings((prev) => {
      const next = { ...prev, rightPanelSizes: sizes }
      saveSettings(next)
      return next
    })
  }, [])

  const createProject = async (name: string, folder: string) => {
    setBusy(true)
    setError(null)
    try {
      const session = await api.createSession(name, folder)
      setWorkspaceDialog(null)
      await applySession(session)
      setLeftTab('files')
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const openFolder = async (folder: string) => {
    setBusy(true)
    setError(null)
    try {
      const session = await api.openSession({ folder })
      setWorkspaceDialog(null)
      await applySession(session)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const openProjectFile = async (projectFile: string) => {
    setBusy(true)
    setError(null)
    try {
      const session = await api.openSession({ projectFile })
      setWorkspaceDialog(null)
      await applySession(session)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const onProjectsMenuChange = (value: string) => {
    if (!value) return
    if (value === '__open__') {
      setWorkspaceDialog('open')
      return
    }
    void openFolder(value)
  }

  const projectsMenuValue =
    workspaceRoot && exampleProjects.some((p) => p.folder === workspaceRoot)
      ? workspaceRoot
      : ''

  const snapshotRequest = () => {
    const snapshot = canvasApiRef.current?.getSnapshot()
    if (!snapshot) return null
    return {
      ...snapshot,
      structureNotation,
      levels: viewPayloadRef.current?.hierarchicalLevels ?? levels,
    }
  }

  const saveProject = async () => {
    const projectId = project?.id
    if (!projectId) return
    setBusy(true)
    setError(null)
    const outcome = await runSave({
      settle: settleLayoutWrites,
      currentViewId: () => viewPayloadRef.current?.view.id ?? null,
      readSnapshot: snapshotRequest,
      saveProject: () => {
        const latest = projectRef.current ?? project
        return api.saveProject(projectId, {
          name: latest.name,
          visualization: latest.visualization,
        })
      },
      saveSnapshot: (viewId, snapshot) =>
        api.saveViewSnapshot(projectId, viewId, snapshot),
      reportFailure: (message, viewId) =>
        void eventLog.report({ message, viewId }),
    })
    if (outcome.project) setProject(outcome.project)
    if (outcome.error) setError(outcome.error)
    if (outcome.openDrawer) eventLog.setOpen(true)
    await eventLog.refresh()
    setBusy(false)
  }

  const checkRestoredDiagram = useCallback(() => {
    const canvas = canvasApiRef.current
    const projectId = projectRef.current?.id
    const view = viewPayloadRef.current
    if (!canvas || !projectId || !view) return
    if (!restoreCheck.claim(diagramEpochRef.current, canvas.isAutoRoutePending())) {
      return
    }
    const snapshot = canvas.getSnapshot()
    if (!snapshot) return
    void api
      .compareView(projectId, view.view.id, {
        ...snapshot,
        structureNotation,
        levels: view.hierarchicalLevels ?? levels,
        trigger: 'restore',
      })
      .then((result) => {
        if (result.events.length) void refreshEvents()
      })
      .catch(() => {})
  }, [levels, refreshEvents, restoreCheck, structureNotation])

  const compareWithSaved = async () => {
    const viewId = viewPayloadRef.current?.view.id
    const snapshot = snapshotRequest()
    if (!project || !viewId || !snapshot) return
    try {
      await api.compareView(project.id, viewId, snapshot)
    } catch (e) {
      void eventLog.report({ message: String(e), viewId })
    }
    await eventLog.refresh()
  }

  const deleteProject = async () => {
    if (!project) return
    const ok = window.confirm(
      `Delete project metadata for “${project.name}”? SysML source files on disk are kept.`,
    )
    if (!ok) return
    setBusy(true)
    setError(null)
    try {
      await api.deleteProject(project.id)
      setProject(null)
      setWorkspaceRoot(null)
      setViewPayload(null)
      setActiveViewId(null)
      setSelectedId(null)
      setCanvasMode({ type: 'diagram' })
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const exportViewJson = async () => {
    if (!project || !activeViewId) return
    setBusy(true)
    setError(null)
    try {
      const { path } = await api.exportView(project.id, activeViewId)
      if (path == null) return
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const applyProject = async (p: Project) => {
    setProject(p)
    if (activeViewId) {
      await loadView(p.id, activeViewId)
    } else if (p.views.length) {
      await loadView(p.id, p.views[0].id)
      setLeftTab('views')
    }
  }

  const addFileByPath = async () => {
    if (!project) {
      setError('Create or open a project first.')
      return
    }
    const raw = window.prompt('Relative path to .sysml under the project folder', 'model.sysml')
    if (!raw) return
    const path = normalizeRelSysmlPath(raw)
    if (!path) {
      setError('Invalid relative path')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const latest = await api.addFileByPath(project.id, path)
      await applyProject(latest)
      setLeftTab('views')
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const refreshFile = async (fileId: string) => {
    if (!project) return
    setBusy(true)
    setError(null)
    try {
      const p = await api.refreshFile(project.id, fileId)
      await applyProject(p)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const mutateAndSync = async (fn: () => Promise<Project>) => {
    if (!project) return
    setBusy(true)
    setError(null)
    try {
      const p = await fn()
      await applyProject(p)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const printDiagrams = useMemo(() => {
    if (!project) return []
    return project.views.map((v) => ({
      id: v.id,
      name: v.name,
      widthPx: 640,
      heightPx: 480,
    }))
  }, [project])

  const onNodesMoved = useCallback(
    async (
      nodes: Record<string, Partial<VisualizationNode>>,
      edges?: Record<string, Partial<VisualizationEdge>>,
      targetViewId?: string,
    ) => {
      if (!project) return
      try {
        const viewId = targetViewId ?? viewPayload?.view.id
        const patched = await patchVisualization(project.id, {
          nodes,
          ...(edges && Object.keys(edges).length ? { edges } : {}),
          ...(viewId ? { viewId } : {}),
          structureNotation,
        })
        setProject(patched)
        setViewPayload((prev) => {
          if (!prev || (viewId && prev.view.id !== viewId)) return prev
          const nextNodes = { ...prev.visualization.nodes }
          for (const [id, patch] of Object.entries(nodes)) {
            nextNodes[id] = {
              ...(nextNodes[id] || {
                artifactId: id,
                x: 0,
                y: 0,
                width: 180,
                height: 110,
                symbolRef: 'default-part',
                side: null,
                offset: null,
              }),
              ...patch,
              artifactId: id,
            }
          }
          const nextEdges = { ...prev.visualization.edges }
          if (edges) {
            for (const [id, patch] of Object.entries(edges)) {
              const existing = nextEdges[id]
              nextEdges[id] = {
                artifactId: id,
                routing: patch.routing ?? existing?.routing ?? 'direct',
                waypoints: patch.waypoints ?? existing?.waypoints ?? [],
                labelOffset:
                  patch.labelOffset ?? existing?.labelOffset ?? { x: 0, y: 0 },
                style: patch.style ?? existing?.style,
                sourceSide: 'sourceSide' in patch ? patch.sourceSide : existing?.sourceSide,
                sourceOffset: 'sourceOffset' in patch ? patch.sourceOffset : existing?.sourceOffset,
                targetSide: 'targetSide' in patch ? patch.targetSide : existing?.targetSide,
                targetOffset: 'targetOffset' in patch ? patch.targetOffset : existing?.targetOffset,
                sourceAnchorId: 'sourceAnchorId' in patch ? patch.sourceAnchorId : existing?.sourceAnchorId,
                targetAnchorId: 'targetAnchorId' in patch ? patch.targetAnchorId : existing?.targetAnchorId,
                editLocked:
                  patch.editLocked !== undefined
                    ? patch.editLocked
                    : existing?.editLocked,
              }
            }
          }
          return {
            ...prev,
            visualization: {
              ...prev.visualization,
              nodes: nextNodes,
              edges: nextEdges,
            },
          }
        })
      } catch (e) {
        setError(String(e))
      }
    },
    [project, viewPayload?.view.id, structureNotation, patchVisualization],
  )

  /** Save a Details-panel geometry change and show it on the canvas at once. */
  const applyDetailsGeometry = (patch: Record<string, Partial<VisualizationNode>>) => {
    setGeometryRequest((prev) => ({ nodes: patch, seq: (prev?.seq ?? 0) + 1 }))
    void onNodesMoved(patch)
  }

  const onHierarchyOverrideChange = useCallback(
    async (override: number | null) => {
      if (!project || !activeViewId) return
      try {
        await patchVisualization(project.id, {
          viewId: activeViewId,
          hierarchicalLevelsOverride: override,
          structureNotation,
        })
        await loadView(project.id, activeViewId)
      } catch (e) {
        setError(String(e))
      }
    },
    [project, activeViewId, loadView, structureNotation],
  )

  const onViewFiltersChange = useCallback(
    async (filters: import('./api').ViewFilterRow[]) => {
      if (!project || !activeViewId) return
      try {
        await patchVisualization(project.id, {
          viewId: activeViewId,
          viewFilters: filters,
          structureNotation,
        })
        setViewPayload((prev) =>
          prev ? { ...prev, viewFilters: filters } : prev,
        )
      } catch (e) {
        setError(String(e))
      }
    },
    [project, activeViewId, structureNotation],
  )

  const onLayoutScopesChange = useCallback(
    async (scopes: import('./api').LayoutScope[]) => {
      if (!project || !activeViewId) return
      try {
        await patchVisualization(project.id, {
          viewId: activeViewId,
          layoutScopes: scopes,
          structureNotation,
        })
        setViewPayload((prev) =>
          prev ? { ...prev, layoutScopes: scopes } : prev,
        )
      } catch (e) {
        setError(String(e))
      }
    },
    [project, activeViewId, structureNotation],
  )

  const onAutoLayoutEdgeKindsChange = useCallback(
    async (kinds: import('./api').AutoLayoutEdgeKinds) => {
      if (!project || !activeViewId) return
      try {
        await patchVisualization(project.id, {
          viewId: activeViewId,
          autoLayoutEdgeKinds: kinds,
          structureNotation,
        })
        setViewPayload((prev) =>
          prev ? { ...prev, autoLayoutEdgeKinds: kinds } : prev,
        )
      } catch (e) {
        setError(String(e))
      }
    },
    [project, activeViewId, structureNotation],
  )

  const onSequenceLayoutChange = useCallback(
    async (layout: import('./api').SequenceLayout | null) => {
      if (!project || !activeViewId) return
      try {
        await patchVisualization(project.id, {
          viewId: activeViewId,
          sequenceLayout: layout,
          structureNotation,
        })
        setViewPayload((prev) =>
          prev ? { ...prev, sequenceLayout: layout } : prev,
        )
      } catch (e) {
        setError(String(e))
      }
    },
    [project, activeViewId, structureNotation],
  )

  // The matrix choice is saved one request per view at a time, last choice wins; a
  // failed save rolls the display back to the last saved choice.
  const structureNotationRef = useRef(structureNotation)
  structureNotationRef.current = structureNotation
  const matrixProjectId = project?.id
  const matrixSaver = useMemo(
    () =>
      createChoiceSaver<import('./api').RealizationMatrixLayout | null>(
        (viewId, layout) =>
          patchVisualization(matrixProjectId ?? '', {
            viewId,
            realizationMatrix: layout,
            structureNotation: structureNotationRef.current,
          }),
        (viewId, confirmed, e) => {
          setViewPayload((prev) =>
            prev && prev.view.id === viewId
              ? { ...prev, realizationMatrix: confirmed }
              : prev,
          )
          setError(`The matrix choice could not be saved: ${String(e)}`)
        },
      ),
    [patchVisualization, matrixProjectId],
  )
  const onRealizationMatrixChange = useCallback(
    (layout: import('./api').RealizationMatrixLayout) => {
      const target = choiceTarget(viewPayload, 'realizationMatrix')
      if (!project || !target) return
      setViewPayload((prev) =>
        prev && prev.view.id === target.viewId ? { ...prev, realizationMatrix: layout } : prev,
      )
      void matrixSaver.save(target.viewId, layout, target.initial)
    },
    [project, viewPayload, matrixSaver],
  )

  // The lane choice of a use case realization view goes through the same saver, one request
  // per view at a time; a failed save rolls the display back to the last saved choice.
  const laneProjectId = project?.id
  const laneSaver = useMemo(
    () =>
      createChoiceSaver<import('./api').UseCaseRealizationLayout | null>(
        (viewId, layout) =>
          patchVisualization(laneProjectId ?? '', {
            viewId,
            useCaseRealizationLayout: layout,
            structureNotation: structureNotationRef.current,
          }),
        (viewId, confirmed, e) => {
          setViewPayload((prev) =>
            prev && prev.view.id === viewId
              ? { ...prev, useCaseRealizationLayout: confirmed }
              : prev,
          )
          setError(`The lane choice could not be saved: ${String(e)}`)
        },
      ),
    [patchVisualization, laneProjectId],
  )
  const onUseCaseRealizationLayoutChange = useCallback(
    (layout: import('./api').UseCaseRealizationLayout | null) => {
      const target = choiceTarget(viewPayload, 'useCaseRealizationLayout')
      if (!project || !target) return
      setViewPayload((prev) =>
        prev && prev.view.id === target.viewId
          ? { ...prev, useCaseRealizationLayout: layout }
          : prev,
      )
      void laneSaver.save(target.viewId, layout, target.initial)
    },
    [project, viewPayload, laneSaver],
  )

  const onPortsMoved = useCallback(
    async (
      moves: { portId: string; side: PortSide; offset: number }[],
    ) => {
      if (!project || !moves.length) return
      try {
        const viewId = viewPayload?.view.id
        const nodes = Object.fromEntries(
          moves.map((m) => [
            m.portId,
            { artifactId: m.portId, side: m.side, offset: m.offset },
          ]),
        )
        const patched = await patchVisualization(project.id, {
          nodes,
          ...(viewId ? { viewId } : {}),
          structureNotation,
        })
        setProject(patched)
        setViewPayload((prev) => {
          if (!prev) return prev
          const nextNodes = { ...prev.visualization.nodes }
          for (const m of moves) {
            const existing = nextNodes[m.portId]
            nextNodes[m.portId] = {
              ...existing,
              artifactId: m.portId,
              x: existing?.x ?? 0,
              y: existing?.y ?? 0,
              width: existing?.width ?? 12,
              height: existing?.height ?? 12,
              symbolRef: existing?.symbolRef ?? 'default-port',
              side: m.side,
              offset: m.offset,
              style: existing?.style,
            }
          }
          return {
            ...prev,
            visualization: {
              ...prev.visualization,
              nodes: nextNodes,
            },
          }
        })
      } catch (e) {
        setError(String(e))
      }
    },
    [project, viewPayload?.view.id, structureNotation],
  )

  const onPortMoved = useCallback(
    async (portId: string, side: PortSide, offset: number) => {
      await onPortsMoved([{ portId, side, offset }])
    },
    [onPortsMoved],
  )

  const onRelationEndMoved = useCallback(
    async (
      artifactId: string,
      end: 'source' | 'target',
      side: PortSide,
      offset: number,
      companion?: { side: PortSide; offset: number },
    ) => {
      if (!project) return
      // Persist synthetic Arcadia composition/aggregation under the view layout too.
      const patch =
        end === 'source'
          ? {
              sourceSide: side,
              sourceOffset: offset,
              ...(companion
                ? {
                    targetSide: companion.side,
                    targetOffset: companion.offset,
                  }
                : {}),
            }
          : {
              targetSide: side,
              targetOffset: offset,
              ...(companion
                ? {
                    sourceSide: companion.side,
                    sourceOffset: companion.offset,
                  }
                : {}),
            }
      try {
        const viewId = viewPayload?.view.id
        const patched = await patchVisualization(project.id, {
          viewId: viewId || undefined,
          structureNotation,
          edges: { [artifactId]: { artifactId, ...patch } },
        })
        // Keep identity stable — only merge visualization/viewLayouts from response
        setProject((prev) =>
          prev
            ? {
                ...prev,
                visualization: patched.visualization,
                viewLayouts: patched.viewLayouts,
                updatedAt: patched.updatedAt,
              }
            : patched,
        )
        setViewPayload((prev) => {
          if (!prev) return prev
          const existing = prev.visualization.edges[artifactId]
          return {
            ...prev,
            visualization: {
              ...prev.visualization,
              edges: {
                ...prev.visualization.edges,
                [artifactId]: {
                  artifactId,
                  routing: existing?.routing ?? 'direct',
                  waypoints: existing?.waypoints ?? [],
                  labelOffset: existing?.labelOffset,
                  style: existing?.style,
                  sourceSide: existing?.sourceSide,
                  sourceOffset: existing?.sourceOffset,
                  targetSide: existing?.targetSide,
                  targetOffset: existing?.targetOffset,
                  sourceAnchorId: existing?.sourceAnchorId,
                  targetAnchorId: existing?.targetAnchorId,
                  editLocked: existing?.editLocked,
                  ...patch,
                },
              },
            },
          }
        })
      } catch (e) {
        setError(String(e))
      }
    },
    [project, viewPayload?.view.id, structureNotation],
  )

  const onAutorouteConnection = useCallback((connectionId: string) => {
    setAutorouteRequest((prev) => ({
      connectionId,
      seq: (prev?.seq ?? 0) + 1,
    }))
  }, [])

  const onWaypointsMoved = useCallback(
    async (
      connectionId: string,
      waypoints: { x: number; y: number; locked?: boolean }[],
    ) => {
      if (!project) return
      try {
        const viewId = viewPayload?.view.id
        const patched = await patchVisualization(project.id, {
          edges: { [connectionId]: { artifactId: connectionId, waypoints } },
          ...(viewId ? { viewId } : {}),
          structureNotation,
        })
        setProject(patched)
        setViewPayload((prev) => {
          if (!prev) return prev
          const existing = prev.visualization.edges[connectionId]
          return {
            ...prev,
            visualization: {
              ...prev.visualization,
              edges: {
                ...prev.visualization.edges,
                [connectionId]: {
                  artifactId: connectionId,
                  routing: existing?.routing ?? 'direct',
                  waypoints,
                  labelOffset: existing?.labelOffset ?? { x: 0, y: 0 },
                  style: existing?.style,
                  sourceSide: existing?.sourceSide,
                  sourceOffset: existing?.sourceOffset,
                  targetSide: existing?.targetSide,
                  targetOffset: existing?.targetOffset,
                  sourceAnchorId: existing?.sourceAnchorId,
                  targetAnchorId: existing?.targetAnchorId,
                  editLocked: existing?.editLocked,
                },
              },
            },
          }
        })
      } catch (e) {
        setError(String(e))
      }
    },
    [project, viewPayload?.view.id, structureNotation],
  )

  const onLabelOffsetMoved = useCallback(
    async (connectionId: string, labelOffset: { x: number; y: number }) => {
      if (!project) return
      try {
        const viewId = viewPayload?.view.id
        const patched = await patchVisualization(project.id, {
          edges: { [connectionId]: { artifactId: connectionId, labelOffset } },
          ...(viewId ? { viewId } : {}),
          structureNotation,
        })
        setProject(patched)
        setViewPayload((prev) => {
          if (!prev) return prev
          const existing = prev.visualization.edges[connectionId]
          return {
            ...prev,
            visualization: {
              ...prev.visualization,
              edges: {
                ...prev.visualization.edges,
                [connectionId]: {
                  artifactId: connectionId,
                  routing: existing?.routing ?? 'direct',
                  waypoints: existing?.waypoints ?? [],
                  labelOffset,
                  style: existing?.style,
                  sourceSide: existing?.sourceSide,
                  sourceOffset: existing?.sourceOffset,
                  targetSide: existing?.targetSide,
                  targetOffset: existing?.targetOffset,
                  sourceAnchorId: existing?.sourceAnchorId,
                  targetAnchorId: existing?.targetAnchorId,
                  editLocked: existing?.editLocked,
                },
              },
            },
          }
        })
      } catch (e) {
        setError(String(e))
      }
    },
    [project, viewPayload?.view.id, structureNotation],
  )

  const onRoutingChange = useCallback(
    async (connectionId: string, routing: RoutingType) => {
      if (!project) return
      try {
        const viewId = viewPayload?.view.id
        const patched = await patchVisualization(project.id, {
          edges: { [connectionId]: { artifactId: connectionId, routing } },
          ...(viewId ? { viewId } : {}),
          structureNotation,
        })
        setProject(patched)
        setViewPayload((prev) => {
          if (!prev) return prev
          const existing = prev.visualization.edges[connectionId]
          return {
            ...prev,
            visualization: {
              ...prev.visualization,
              edges: {
                ...prev.visualization.edges,
                [connectionId]: {
                  artifactId: connectionId,
                  routing,
                  waypoints: existing?.waypoints ?? [],
                  labelOffset: existing?.labelOffset ?? { x: 0, y: 0 },
                  style: existing?.style,
                  sourceSide: existing?.sourceSide,
                  sourceOffset: existing?.sourceOffset,
                  targetSide: existing?.targetSide,
                  targetOffset: existing?.targetOffset,
                  sourceAnchorId: existing?.sourceAnchorId,
                  targetAnchorId: existing?.targetAnchorId,
                  editLocked: existing?.editLocked,
                },
              },
            },
          }
        })
      } catch (e) {
        setError(String(e))
      }
    },
    [project, viewPayload?.view.id, structureNotation],
  )

  const onStylesChange = useCallback(
    async (
      styles: Record<string, ElementStyle>,
      kind: 'node' | 'edge' = 'node',
    ) => {
      if (!project || !Object.keys(styles).length) return
      try {
        const patch =
          kind === 'edge'
            ? {
                edges: Object.fromEntries(
                  Object.entries(styles).map(([id, style]) => [
                    id,
                    { artifactId: id, style },
                  ]),
                ),
              }
            : {
                nodes: Object.fromEntries(
                  Object.entries(styles).map(([id, style]) => [
                    id,
                    { artifactId: id, style },
                  ]),
                ),
              }
        const patched = await patchVisualization(project.id, patch)
        setProject(patched)
        setViewPayload((prev) => {
          if (!prev) return prev
          if (kind === 'edge') {
            const nextEdges = { ...prev.visualization.edges }
            for (const [id, style] of Object.entries(styles)) {
              const existing = nextEdges[id]
              nextEdges[id] = {
                artifactId: id,
                routing: existing?.routing ?? 'direct',
                waypoints: existing?.waypoints ?? [],
                labelOffset: existing?.labelOffset ?? { x: 0, y: 0 },
                style,
                sourceSide: existing?.sourceSide,
                sourceOffset: existing?.sourceOffset,
                targetSide: existing?.targetSide,
                targetOffset: existing?.targetOffset,
                sourceAnchorId: existing?.sourceAnchorId,
                targetAnchorId: existing?.targetAnchorId,
                editLocked: existing?.editLocked,
              }
            }
            return {
              ...prev,
              visualization: { ...prev.visualization, edges: nextEdges },
            }
          }
          const nextNodes = { ...prev.visualization.nodes }
          for (const [id, style] of Object.entries(styles)) {
            const existing = nextNodes[id]
            nextNodes[id] = {
              artifactId: id,
              x: existing?.x ?? 0,
              y: existing?.y ?? 0,
              width: existing?.width ?? 180,
              height: existing?.height ?? 100,
              symbolRef: existing?.symbolRef ?? 'default-part',
              side: existing?.side ?? null,
              offset: existing?.offset ?? null,
              style,
            }
          }
          return {
            ...prev,
            visualization: { ...prev.visualization, nodes: nextNodes },
          }
        })
      } catch (e) {
        setError(String(e))
      }
    },
    [project],
  )

  const onStyleChange = useCallback(
    async (artifactId: string, style: ElementStyle, kind: 'node' | 'edge') => {
      await onStylesChange({ [artifactId]: style }, kind)
    },
    [onStylesChange],
  )

  const vizFormatKind = useCallback(
    (artifactId: string): 'node' | 'edge' | null => {
      if (!project) return null
      const edges =
        viewPayload?.visualization.edges ?? project.visualization.edges
      const nodes =
        viewPayload?.visualization.nodes ?? project.visualization.nodes
      if (edges[artifactId]) return 'edge'
      if (nodes[artifactId]) return 'node'
      const el = project.semantic[artifactId]
      if (!el) return null
      if (
        el.kind === 'connection' ||
        el.kind === 'message' ||
        el.kind === 'transition' ||
        el.kind === 'succession'
      ) {
        return 'edge'
      }
      return 'node'
    },
    [project, viewPayload],
  )

  const styleForArtifact = useCallback(
    (artifactId: string): ElementStyle | undefined => {
      if (!project) return undefined
      const kind = vizFormatKind(artifactId)
      if (kind === 'edge') {
        return (
          viewPayload?.visualization.edges[artifactId]?.style ??
          project.visualization.edges[artifactId]?.style
        )
      }
      return (
        viewPayload?.visualization.nodes[artifactId]?.style ??
        project.visualization.nodes[artifactId]?.style
      )
    },
    [project, viewPayload, vizFormatKind],
  )

  const applyPaintedStyle = useCallback(
    (targetId: string, source: PaintMode) => {
      if (!project) return
      const target = project.semantic[targetId]
      if (!target) return
      const painted = copyStyle(source.style, source.sourceKind, target.kind)
      if (!painted) return
      const kind = vizFormatKind(targetId)
      if (!kind) return
      void onStyleChange(targetId, painted, kind)
    },
    [project, vizFormatKind, onStyleChange],
  )

  const onFormatPaint = useCallback(() => {
    if (!project || !selectedId) return
    if (paintMode) {
      setPaintMode(null)
      return
    }
    const source = project.semantic[selectedId]
    if (!source) return
    const sourceStyle = styleForArtifact(selectedId) || {}
    const next: PaintMode = { style: sourceStyle, sourceKind: source.kind }
    if (selectedIds.length > 1) {
      for (const id of selectedIds) {
        if (id === selectedId) continue
        applyPaintedStyle(id, next)
      }
    }
    setPaintMode(next)
  }, [
    project,
    selectedId,
    selectedIds,
    paintMode,
    styleForArtifact,
    applyPaintedStyle,
  ])

  useEffect(() => {
    if (!paintMode) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPaintMode(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [paintMode])

  const onOpenView = useCallback(
    (viewId: string, opts?: { ctrlKey?: boolean; metaKey?: boolean }) => {
      if (!project) return
      const decision = openTargetDecision({
        viewId,
        modifier: !!(opts?.ctrlKey || opts?.metaKey),
      })
      if (!decision.showMenu) {
        void loadView(project.id, viewId)
        return
      }
      setOpenMenu({
        viewId,
        x: typeof window !== 'undefined' ? window.innerWidth / 2 - 80 : 0,
        y: typeof window !== 'undefined' ? window.innerHeight / 3 : 0,
      })
    },
    [project, loadView],
  )

  const applyOpenChoice = useCallback(
    (choice: 'same-tab' | 'new-tab' | 'new-window', viewId: string) => {
      setOpenMenu(null)
      if (!project) return
      if (choice === 'new-window') {
        window.open(viewWindowUrl(viewId), '_blank', 'noopener,noreferrer')
        return
      }
      void loadView(project.id, viewId, { newTab: choice === 'new-tab' })
    },
    [project, loadView],
  )

  const onConnectPorts = useCallback(
    async (_sourcePortId: string, _targetPortId: string) => {
      // SysML sources are read-only; do not create connections via the viewer.
    },
    [],
  )

  const textFile = project?.files.find(
    (f) => canvasMode.type === 'text' && f.id === canvasMode.fileId,
  )

  const runPrint = useCallback(
    async (options: {
      selected: Record<string, boolean>
      mode: import('./features/print/printLayout').PrintMode
      includeDescriptions: boolean
    }) => {
      if (!project) return
      setPrintOpen(false)
      const pages = buildPrintPages({
        diagrams: printDiagrams,
        selected: options.selected,
        mode: options.mode,
        sheet,
      })
      if (!pages.length) return

      setPrintPreparing(true)
      setError(null)
      try {
        const enriched = await Promise.all(
          pages.map(async (page) => ({
            ...page,
            diagrams: await Promise.all(
              page.diagrams.map(async (d) => {
                // Prefer the live canvas payload for the open view so print
                // matches hierarchy depth / notation currently on screen.
                const live =
                  viewPayload && viewPayload.view.id === d.id ? viewPayload : null
                const payload =
                  live ??
                  (await api.getView(
                    project.id,
                    d.id,
                    settings.showDiagramDetails.hierarchicalLevels,
                    settings.showDiagramDetails.structureNotation ?? 'sysmlv2',
                  ))
                let documentation: string | null = null
                if (options.includeDescriptions) {
                  const el = project.semantic[d.id]
                  const path = docPathForArtifact(el, project.semantic, docPaths)
                  if (path) {
                    try {
                      const doc = await api.fetchDocumentation(project.id, path)
                      documentation = doc.content
                    } catch {
                      documentation = null
                    }
                  }
                }
                return { ...d, viewPayload: payload, documentation }
              }),
            ),
          })),
        )
        setPrintReadyIds(new Set())
        setPrintPages(enriched)
      } catch (e) {
        setError(String(e))
        setPrintPages(null)
      } finally {
        setPrintPreparing(false)
      }
    },
    [
      project,
      printDiagrams,
      sheet,
      viewPayload,
      settings.showDiagramDetails.hierarchicalLevels,
      settings.showDiagramDetails.structureNotation,
    ],
  )

  const printDiagramCount = useMemo(
    () => printPages?.reduce((n, p) => n + p.diagrams.length, 0) ?? 0,
    [printPages],
  )

  useEffect(() => {
    if (!printPages || printDiagramCount === 0) return
    if (printReadyIds.size < printDiagramCount) return
    const id = requestAnimationFrame(() => window.print())
    return () => cancelAnimationFrame(id)
  }, [printPages, printDiagramCount, printReadyIds])

  useEffect(() => {
    const clearPrint = () => {
      setPrintPages(null)
      setPrintReadyIds(new Set())
    }
    window.addEventListener('afterprint', clearPrint)
    return () => window.removeEventListener('afterprint', clearPrint)
  }, [])

  const onPrintDiagramReady = useCallback((diagramId: string) => {
    setPrintReadyIds((prev) => {
      if (prev.has(diagramId)) return prev
      const next = new Set(prev)
      next.add(diagramId)
      return next
    })
  }, [])

  const detailsPanelProps: DetailsPanelProps = {
    project,
    viewVisualization: viewPayload?.visualization,
    viewPayload,
    globalHierarchicalLevels: settings.showDiagramDetails.hierarchicalLevels,
    selectedId,
    selectedIds,
    editorMode,
    viewMode: settings.viewMode,
    onHierarchyOverrideChange: (override) =>
      void onHierarchyOverrideChange(override),
    onViewFiltersChange: (filters) => void onViewFiltersChange(filters),
    onRoutingChange: (id, routing) => void onRoutingChange(id, routing),
    onAutoroute: (id) => void onAutorouteConnection(id),
    onWaypointsChange: (id, wps) => void onWaypointsMoved(id, wps),
    onStyleChange: (id, style, kind) => void onStyleChange(id, style, kind),
    onStylesChange: (styles, kind) => void onStylesChange(styles, kind),
    onFormatPaint,
    paintModeActive: !!paintMode,
    onRename: (id, name) =>
      void mutateAndSync(() => api.renameArtifact(project!.id, id, name)),
    onMetadataKeywordsChange: (id, metadataKeywords) =>
      void mutateAndSync(() =>
        api.patchArtifact(project!.id, id, { metadataKeywords }),
      ),
    onAddPart: (parentId) =>
      void mutateAndSync(() => api.addPart(project!.id, { parentId })),
    onAddPort: (parentId) =>
      void mutateAndSync(() => api.addPort(project!.id, { parentId })),
    onAddAttribute: (parentId) =>
      void mutateAndSync(() => api.addAttribute(project!.id, { parentId })),
    onDelete: (id) => {
      if (!window.confirm('Delete this element?')) return
      void mutateAndSync(() => api.deleteArtifact(project!.id, id))
    },
    onRetargetRelation: (id, sourceId, targetId) => {
      void mutateAndSync(() =>
        api.updateRelationEnds(project!.id, id, sourceId, targetId),
      )
    },
    onOpenRelated: openRelatedDetails,
    onOpenDependencyTree: openDependencyTree,
    realization,
    onLocateInModelView: (artifactId) => {
      setLeftTab('views')
      setSelectedId(artifactId)
      setLocateInModel((prev) => ({
        artifactId,
        seq: (prev?.seq ?? 0) + 1,
      }))
    },
    onPositionChange: (id, position) =>
      applyDetailsGeometry({ [id]: { artifactId: id, ...position } }),
    onSizeChange: (ids, size) => {
      const semantic =
        viewPayload?.semantic ?? project?.semantic ?? {}
      const vizNodes =
        viewPayload?.visualization.nodes ??
        project?.visualization.nodes ??
        {}
      const rootId = viewPayload?.view.rootArtifactId
      const isWhitebox = viewPayload?.diagramMode === 'whitebox'
      const patch: Record<string, Partial<VisualizationNode>> = {}
      for (const id of ids) {
        const isBoundary = isWhitebox && rootId === id
        const clamped = clampPartSize(size, { isBoundary })
        // Never below what the port labels need: the field shows what is drawn.
        const fitted = fittedPartMinimum(id, semantic, { nodes: vizNodes, edges: {} })
        if (clamped.width != null) clamped.width = Math.max(clamped.width, fitted.width)
        if (clamped.height != null) clamped.height = Math.max(clamped.height, fitted.height)
        patch[id] = { artifactId: id, ...clamped }
        if (clamped.height == null) continue
        const part = semantic[id]
        for (const childId of part?.children || []) {
          const child = semantic[childId]
          if (child?.kind !== 'port') continue
          const portViz = vizNodes[childId]
          if (portViz?.side == null || portViz.offset == null) continue
          const nextOffset = clampPortOffset(
            Number(portViz.offset),
            portViz.side as PortSide,
            clamped.height,
            { isBoundary },
          )
          if (nextOffset === portViz.offset) continue
          patch[childId] = {
            artifactId: childId,
            side: portViz.side,
            offset: nextOffset,
          }
        }
      }
      applyDetailsGeometry(patch)
    },
    onEditLockChange: (id, locked) => {
      if (!viewPayload) return
      const patch = lockTargets(
        [id],
        viewPayload.visualization.nodes,
        viewPayload.visualization.edges,
        locked,
      )
      void onNodesMoved(patch.nodes, patch.edges)
    },
  }

  const activeCanvasTab = activeTab(canvasTabs)

  return (
    <div className={`app-shell${printPages ? ' printing' : ''}`}>
      <header className="app-header no-print">
        <div className="brand">SysML Viewer</div>
        <div className="header-actions">
          <WorkspaceLabel name={project?.name} root={workspaceRoot} />
          {exampleProjects.length > 0 && (
            <select
              className="projects-menu"
              aria-label="Example projects"
              value={projectsMenuValue}
              disabled={busy}
              onChange={(e) => onProjectsMenuChange(e.target.value)}
            >
              <option value="">Examples…</option>
              {exampleProjects.map((p) => (
                <option key={p.id} value={p.folder}>
                  {p.name}
                </option>
              ))}
              <option value="__open__">Open other…</option>
            </select>
          )}
          {tutorials.length > 0 && (
            <select
              className="projects-menu"
              aria-label="Tutorials"
              value=""
              onChange={(e) => {
                const id = e.target.value
                if (!id) return
                const item = tutorials.find((t) => t.id === id)
                const title = item?.title || id
                setCanvasTabs((prev) => openTutorialNewTab(prev, id, title))
                setCanvasMode({ type: 'tutorial', tutorialId: id, title })
                e.target.value = ''
              }}
            >
              <option value="">Tutorials…</option>
              {tutorials.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}
          <button type="button" onClick={() => setWorkspaceDialog('new')}>
            New
          </button>
          <button type="button" onClick={() => setWorkspaceDialog('open')}>
            Open
          </button>
          <button type="button" disabled={!project || busy} onClick={() => void saveProject()}>
            Save
          </button>
          <button
            type="button"
            disabled={!project || !activeViewId || busy}
            onClick={() => void exportViewJson()}
            title="Export the open view layout as JSON"
          >
            Export JSON
          </button>
          <button type="button" disabled={!project || busy} onClick={() => void deleteProject()}>
            Delete
          </button>
          <button
            type="button"
            disabled={!project}
            onClick={() => setSheetOpen(true)}
            title="Drawing sheet"
          >
            Sheet
          </button>
          <button
            type="button"
            disabled={!project || !project.views.length}
            onClick={() => setPrintOpen(true)}
          >
            Print
          </button>
          <button
            type="button"
            className="events-btn"
            disabled={!project}
            aria-expanded={eventLog.open}
            onClick={() => eventLog.setOpen(!eventLog.open)}
          >
            Events
            {eventLog.unseenErrors > 0 && (
              <span
                className="events-badge"
                aria-label={`${eventLog.unseenErrors} new errors`}
              >
                {eventLog.unseenErrors}
              </span>
            )}
          </button>
          <button
            type="button"
            className="settings-btn"
            title="Settings"
            aria-label="Settings"
            onClick={() => setSettingsOpen(true)}
          >
            ⚙
          </button>
          {busy && <span className="muted">Working…</span>}
          {printPreparing && <span className="muted">Preparing print…</span>}
          {editorMode && <span className="mode-badge">Editor</span>}
        </div>
      </header>

      {error && (
        <div className="error-banner no-print" role="alert">
          {error}
          <button type="button" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      {elementDialogId && project && project.semantic[elementDialogId] && (
        <ElementDialog
          elementId={elementDialogId}
          size={elementDialogSize}
          onSizeChange={onElementDialogSize}
          onClose={closeElementDialog}
          detailsProps={detailsPanelProps}
          docPaths={docPaths}
          requirementDisplay={settings.requirementDisplay}
          onOpenDoc={openMarkdownDialog}
        />
      )}

      {markdownDialogPath && project && (
        <MarkdownDialog
          projectId={project.id}
          docPath={markdownDialogPath}
          size={markdownDialogSize}
          onSizeChange={onMarkdownDialogSize}
          onClose={closeMarkdownDialog}
          onNavigate={openMarkdownDialog}
        />
      )}

      {useCaseDialogId && project && (
        <UseCaseFlowDialog
          useCaseId={useCaseDialogId}
          semantic={project.semantic}
          onClose={() => setUseCaseDialogId(null)}
          onOpenElement={openRelatedDetails}
          onOpenDependencyTree={openDependencyTree}
          onOpenAction={(actionId) => {
            setUseCaseDialogId(null)
            void loadView(project.id, `artifact::${actionId}`, { newTab: true })
          }}
        />
      )}

      {dependencyTreeId && project && project.semantic[dependencyTreeId] && (
        <DependencyTreeDialog
          projectId={project.id}
          elementId={dependencyTreeId}
          semantic={project.semantic}
          onClose={closeDependencyTree}
          onOpenElement={openRelatedDetails}
        />
      )}

      {openMenu && (
        <div
          className="open-target-menu"
          style={{ left: openMenu.x, top: openMenu.y }}
          role="menu"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => applyOpenChoice('same-tab', openMenu.viewId)}
          >
            Same tab
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => applyOpenChoice('new-tab', openMenu.viewId)}
          >
            New tab
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => applyOpenChoice('new-window', openMenu.viewId)}
          >
            New window
          </button>
          <button type="button" onClick={() => setOpenMenu(null)}>
            Cancel
          </button>
        </div>
      )}

      <SettingsDialog
        open={settingsOpen}
        settings={settings}
        workspaceOpen={!!workspaceRoot}
        onChange={setSettings}
        onClose={() => setSettingsOpen(false)}
      />
      {workspaceDialog && (
        <WorkspaceDialog
          open
          mode={workspaceDialog}
          initialFolder={workspaceRoot || ''}
          exampleProjects={exampleProjects}
          onClose={() => setWorkspaceDialog(null)}
          onCreate={(name, folder) => void createProject(name, folder)}
          onOpenFolder={(folder) => void openFolder(folder)}
          onOpenProjectFile={(pf) => void openProjectFile(pf)}
        />
      )}
      {project && (
        <SheetDialog
          open={sheetOpen}
          sheet={sheet}
          onClose={() => setSheetOpen(false)}
          onSaveTitleBlock={(block) =>
            void mutateAndSync(() => api.putTitleBlock(project.id, block))
          }
          onClearTitleBlock={() =>
            void mutateAndSync(() => api.deleteTitleBlock(project.id))
          }
          onSaveFrame={(frame) =>
            void mutateAndSync(() => api.putFrame(project.id, frame))
          }
          onClearFrame={() => void mutateAndSync(() => api.deleteFrame(project.id))}
        />
      )}
      {project && (
        <PrintDialog
          open={printOpen}
          diagrams={printDiagrams}
          activeViewId={activeViewId}
          sheet={sheet}
          onClose={() => setPrintOpen(false)}
          onPrint={runPrint}
        />
      )}

      <WorkspaceLayout
        layout={settings}
        onLayoutChange={updateHorizontalLayout}
        rightCollapsed={settings.rightPanelCollapsed}
        onToggleRight={toggleRightPanel}
        left={
          <LeftSidebar
            project={project}
            docPaths={docPaths}
            activeTab={leftTab}
            onTabChange={setLeftTab}
            activeViewId={activeViewId}
            selectedArtifactId={selectedId}
            locateInModel={locateInModel}
            onSelectView={(viewId) => {
              if (!project) return
              setSelectedId(viewId)
              void loadView(project.id, viewId)
            }}
            onSelectArtifact={(artifactId) => {
              if (!project) return
              setSelectedId(artifactId)
              const el = project.semantic[artifactId]
              if (el?.kind === 'package') {
                const general = packageDiagramId(project, artifactId)
                if (general) {
                  void loadView(project.id, general)
                  return
                }
              }
              void loadView(project.id, `artifact::${artifactId}`)
            }}
            onArtifactDoubleClick={(artifactId, kind) => {
              const action = diagramDoubleClickAction(kind)
              if (action === 'use-case-flow') setUseCaseDialogId(artifactId)
              else if (action === 'element-dialog') setElementDialogId(artifactId)
            }}
            onAddFilePath={() => void addFileByPath()}
            onRefreshFile={(id) => void refreshFile(id)}
            onDeleteFile={(id) =>
              void mutateAndSync(async () => {
                const p = await api.deleteFile(project!.id, id)
                return p
              })
            }
            onShowText={(fileId) => setCanvasMode({ type: 'text', fileId })}
            onShowMarkdown={(path) => {
              setCanvasMode({ type: 'markdown', docPath: path })
              const title = path.split('/').pop() || path
              setCanvasTabs((prev) => openMarkdownNewTab(prev, path, title))
            }}
          />
        }
        center={
          <main className="canvas-area">
            <div className="canvas-stage">
            <CanvasTabBar
              tabs={canvasTabs.tabs}
              activeId={canvasTabs.activeId}
              onActivate={(tabId) => {
                const next = activateTab(canvasTabs, tabId)
                setCanvasTabs(next)
                const tab = activeTab(next)
                if (!tab || !project) return
                if (tab.kind === 'diagram') {
                  setCanvasMode({ type: 'diagram' })
                  void loadView(project.id, tab.viewId, {
                    recordHistory: true,
                    title: tab.title,
                    syncTab: false,
                  })
                } else if (tab.kind === 'tutorial') {
                  setCanvasMode({
                    type: 'tutorial',
                    tutorialId: tab.tutorialId,
                    title: tab.title,
                  })
                } else {
                  setCanvasMode({ type: 'markdown', docPath: tab.docPath })
                }
              }}
              onClose={(tabId) => {
                const next = closeTab(canvasTabs, tabId)
                setCanvasTabs(next)
                const tab = activeTab(next)
                if (!tab) {
                  setCanvasMode({ type: 'diagram' })
                  return
                }
                if (tab.kind === 'markdown') {
                  setCanvasMode({ type: 'markdown', docPath: tab.docPath })
                } else if (tab.kind === 'tutorial') {
                  setCanvasMode({
                    type: 'tutorial',
                    tutorialId: tab.tutorialId,
                    title: tab.title,
                  })
                } else if (project) {
                  setCanvasMode({ type: 'diagram' })
                  void loadView(project.id, tab.viewId, {
                    recordHistory: false,
                    title: tab.title,
                    syncTab: false,
                  })
                }
              }}
            />
            {canvasMode.type === 'tutorial' ||
            activeCanvasTab?.kind === 'tutorial' ? (
              <TutorialMarkdown
                tutorialId={
                  canvasMode.type === 'tutorial'
                    ? canvasMode.tutorialId
                    : activeCanvasTab?.kind === 'tutorial'
                      ? activeCanvasTab.tutorialId
                      : ''
                }
                title={
                  canvasMode.type === 'tutorial'
                    ? canvasMode.title
                    : activeCanvasTab?.title
                }
              />
            ) : canvasMode.type === 'text' && textFile ? (
              <div className="text-canvas">
                <div className="text-canvas-toolbar">
                  <strong>{textFile.name}</strong>
                  <button type="button" onClick={() => setCanvasMode({ type: 'diagram' })}>
                    Back to diagram
                  </button>
                </div>
                <pre>{textFile.content}</pre>
                {textFile.warnings.length > 0 && (
                  <div className="parse-warnings">
                    <h3>Parse warnings</h3>
                    <ul>
                      {textFile.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : canvasMode.type === 'markdown' ||
              activeCanvasTab?.kind === 'markdown' ? (
              <MarkdownCanvas
                projectId={project?.id}
                docPath={
                  canvasMode.type === 'markdown'
                    ? canvasMode.docPath
                    : activeCanvasTab?.kind === 'markdown'
                      ? activeCanvasTab.docPath
                      : ''
                }
                onBack={() => setCanvasMode({ type: 'diagram' })}
                onOpenDoc={openMarkdownDialog}
              />
            ) : (
              <DiagramCanvas
                view={viewPayload}
                diagramEpoch={diagramEpoch}
                canvasApiRef={canvasApiRef}
                viewMode={settings.viewMode}
                showAttributes={settings.showDiagramDetails.attributes}
                structureNotation={settings.showDiagramDetails.structureNotation}
                nestedPortReveal={settings.nestedPortReveal}
                requirementDisplay={settings.requirementDisplay}
                modelSemantic={project?.semantic}
                selectedConnectionColor={settings.selectedConnectionColor}
                selectedConnectionLinewidthFactor={
                  settings.selectedConnectionLinewidthFactor
                }
                connectionSeparation={settings.connectionSeparation}
                showJumpers={settings.showJumpers}
                includeBindingsInRouting={settings.includeBindingsInRouting}
                sheet={sheet}
                selectedIds={selectedIds}
                formatPaintMode={!!paintMode}
                onSelectArtifact={(artifactId, opts) => {
                  if (paintMode && artifactId) {
                    applyPaintedStyle(artifactId, paintMode)
                    setSelectedIds([artifactId])
                    setPrimaryId(artifactId)
                    return
                  }
                  const next = nextSelection(selectedIds, artifactId, {
                    shift: !!opts?.shift,
                  })
                  setSelectedIds(next.selectedIds)
                  setPrimaryId(next.primaryId)
                }}
                onSelectionFromFlow={(ids) => {
                  const next = selectionFromFlow(ids)
                  setSelectedIds((prev) =>
                    prev.length === next.selectedIds.length &&
                    prev.every((id, i) => id === next.selectedIds[i])
                      ? prev
                      : next.selectedIds,
                  )
                  setPrimaryId((prev) =>
                    prev === next.primaryId ? prev : next.primaryId,
                  )
                }}
                onOpenView={onOpenView}
                onBackView={() => void goBackView()}
                onNodeDoubleClick={(id, kind) => {
                  const action = diagramDoubleClickAction(kind)
                  if (action === 'use-case-flow') setUseCaseDialogId(id)
                  else if (action === 'element-dialog') setElementDialogId(id)
                }}
                onEdgeDoubleClick={(id, kind) => {
                  const action = diagramDoubleClickAction(kind)
                  if (action === 'element-dialog') setElementDialogId(id)
                }}
                onNodesMoved={(nodes, edges, viewId) =>
                  void onNodesMoved(nodes, edges, viewId)
                }
                trackLayoutWrite={pendingWrites.track}
                onDiagramReady={checkRestoredDiagram}
                onClientError={(message, viewId) =>
                  void eventLog.report({ message, viewId })
                }
                onLayoutScopesChange={(scopes) => void onLayoutScopesChange(scopes)}
                onRealizationMatrixChange={onRealizationMatrixChange}
                onSequenceLayoutChange={(layout) =>
                  void onSequenceLayoutChange(layout)
                }
                onUseCaseRealizationLayoutChange={onUseCaseRealizationLayoutChange}
                onAutoLayoutEdgeKindsChange={(kinds) =>
                  void onAutoLayoutEdgeKindsChange(kinds)
                }
                onPortMoved={(portId, side, offset) => void onPortMoved(portId, side, offset)}
                onPortsMoved={(moves) => void onPortsMoved(moves)}
                onRelationEndMoved={(id, end, side, offset, companion) =>
                  void onRelationEndMoved(id, end, side, offset, companion)
                }
                onConnectPorts={(source, target) => void onConnectPorts(source, target)}
                onWaypointsMoved={(id, wps) => void onWaypointsMoved(id, wps)}
                onLabelOffsetMoved={(id, off) => void onLabelOffsetMoved(id, off)}
                autorouteRequest={autorouteRequest}
                geometryRequest={geometryRequest}
              />
            )}
            </div>
            {eventLog.open && (
              <EventsDrawer
                rows={eventLog.rows}
                onClose={() => eventLog.setOpen(false)}
                onCompare={() => void compareWithSaved()}
                canCompare={!!viewPayload && canvasMode.type === 'diagram'}
              />
            )}
          </main>
        }
        right={
          <RightSidebar
            layout={settings}
            onLayoutChange={updateRightLayout}
            onToggle={toggleRightPanel}
            requirementDisplay={settings.requirementDisplay}
            docPaths={docPaths}
            onOpenDoc={openMarkdownDialog}
            {...detailsPanelProps}
          />
        }
      />

      {printPages && (
        <PrintSheet
          pages={printPages}
          sheet={sheet}
          viewMode={settings.viewMode}
          showAttributes={settings.showDiagramDetails.attributes}
          selectedConnectionColor={settings.selectedConnectionColor}
          selectedConnectionLinewidthFactor={
            settings.selectedConnectionLinewidthFactor
          }
          connectionSeparation={settings.connectionSeparation}
          modelSemantic={project?.semantic}
          onDiagramReady={onPrintDiagramReady}
        />
      )}
    </div>
  )
}

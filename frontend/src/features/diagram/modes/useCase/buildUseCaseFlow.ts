import { useCaseLabel } from './useCaseLabel'
import type { Edge, Node } from '@xyflow/react'
import { MarkerType } from '@xyflow/react'
import type { SemanticElement } from '../../../../api'
import { orientEdgeHandles } from '../../layout/dependencyLayout'
import { fixedActionNodeSize } from '../actionFlow/actionNodeSize'
import { feedbackEdgeIds, layoutFlowTopDown, routeFlowLoops, stretchBars } from '../../layout/flowLayout'
import { branchHints, controlKind, isAnonymousControl } from '../actionFlow/controlNodes'
import {
  elementDisplayName,
  useCaseRequirementLinks,
} from '../../../details/elementRelations'

export type UseCaseRequirement = {
  id: string
  /** objective, refine, derive, satisfy or requirement (declared inside). */
  label: string
  /** `REQ-PERF-06 PowerModes` */
  name: string
}

export type UseCaseFlowParams = {
  title: string
  actors: string[]
  subjects: string[]
  objective: string
  /** Requirements this use case traces to, from the whole model. */
  requirements: UseCaseRequirement[]
}

export type UseCaseFlowGraph = {
  params: UseCaseFlowParams
  nodes: Node[]
  edges: Edge[]
  /** Action artifact ids that should open as separate diagrams (not expanded). */
  actionLinks: string[]
}

/** Centre of the middle lane; branches take lanes beside it. */
const COL_CX = 160
const TOP_Y = 40
/** Free space between two rows of steps. */
const ROW_GAP = 42
/** Free space between two lanes. */
const LANE_GAP = 60
const STEP_SIZE = { width: 160, height: 48 }

function childrenOf(
  parentId: string,
  semantic: Record<string, SemanticElement>,
): SemanticElement[] {
  return Object.values(semantic).filter((e) => e.parentId === parentId)
}

function isPerform(el: SemanticElement): boolean {
  return (el.metadataKeywords || []).includes('perform')
}

function resolvePerformTarget(
  el: SemanticElement,
  semantic: Record<string, SemanticElement>,
): SemanticElement | null {
  const ref = el.typeRef || el.name
  const matches = Object.values(semantic).filter(
    (e) => e.id !== el.id && e.name === ref && (e.kind === 'case' || e.kind === 'action'),
  )
  return (
    matches.find((e) => e.kind === 'case') ||
    matches.find((e) => e.kind === 'action') ||
    null
  )
}

/**
 * Build left-side params + top-down flow graph for a use case.
 * CaseScenario performs are expanded inline; plain actions become links.
 */
export function buildUseCaseFlow(
  useCaseId: string,
  semantic: Record<string, SemanticElement>,
): UseCaseFlowGraph {
  const uc = semantic[useCaseId]
  const kids = uc ? childrenOf(useCaseId, semantic) : []
  const actors = kids.filter((e) => e.kind === 'actor').map((e) => e.name)
  const subjects = kids
    .filter(
      (e) =>
        e.kind === 'part' && (e.metadataKeywords || []).includes('subject'),
    )
    .map((e) => e.name)
  const requirements: UseCaseRequirement[] = uc
    ? useCaseRequirementLinks(semantic, useCaseId).map((link) => ({
        id: link.requirementId,
        label: link.label,
        name: elementDisplayName(semantic[link.requirementId], link.requirementId),
      }))
    : []
  // The requirements named by `objective X;`, else the use case text (the
  // parser folds `objective { doc }` into the use case documentation).
  const objective =
    requirements
      .filter((r) => r.label === 'objective')
      .map((r) => r.name)
      .join(', ') ||
    uc?.documentation ||
    ''

  const params: UseCaseFlowParams = {
    title: uc ? useCaseLabel(uc) : useCaseId,
    actors,
    subjects,
    objective,
    requirements,
  }

  const actions = kids.filter((e) => e.kind === 'action')
  const successions = kids.filter((e) => e.kind === 'succession')
  const actionLinks: string[] = []

  type FlowStep = { id: string; label: string; kind: string; expandOf?: string; anonymous?: boolean }
  const steps: FlowStep[] = []
  const seen = new Set<string>()

  const addActionNode = (el: SemanticElement) => {
    if (seen.has(el.id)) return
    seen.add(el.id)
    if (isPerform(el)) {
      const target = resolvePerformTarget(el, semantic)
      if (target?.kind === 'case') {
        steps.push({
          id: el.id,
          label: el.name,
          kind: 'performCase',
          expandOf: target.id,
        })
        const inner = childrenOf(target.id, semantic).filter(
          (e) => e.kind === 'action',
        )
        for (const a of inner) {
          if (seen.has(`exp:${a.id}`)) continue
          seen.add(`exp:${a.id}`)
          steps.push({
            id: `exp:${a.id}`,
            label: `${target.name}.${a.name}`,
            kind: controlKind(a) ?? 'action',
          })
        }
        return
      }
      if (target?.kind === 'action') {
        actionLinks.push(target.id)
        steps.push({ id: el.id, label: el.name, kind: 'actionLink' })
        return
      }
    }
    const kind =
      (el.typeRef || '').toLowerCase() === 'start'
        ? 'start'
        : (el.typeRef || '').toLowerCase() === 'done'
          ? 'done'
          : (controlKind(el) ?? 'action')
    steps.push({ id: el.id, label: el.name, kind })
  }

  for (const a of actions) addActionNode(a)

  // Order by succession chain when possible
  const byId = new Map(steps.map((s) => [s.id, s]))
  const ordered: FlowStep[] = []
  const start = steps.find((s) => s.kind === 'start')
  if (start) {
    const walk = (id: string) => {
      const step = byId.get(id)
      if (!step || ordered.includes(step)) return
      ordered.push(step)
      for (const s of successions) {
        if (s.sourceId === id && s.targetId) walk(s.targetId)
      }
    }
    walk(start.id)
  }
  for (const s of steps) {
    if (!ordered.includes(s)) ordered.push(s)
  }

  const nodes: Node[] = ordered.map((step) => {
    const shape = {
      isStart: step.kind === 'start',
      isDone: step.kind === 'done',
      isDecision: step.kind === 'decide',
    }
    const control = controlKind({ typeRef: step.kind })
    const artifactId = step.id.startsWith('exp:') ? step.id.slice(4) : step.id
    // The same circles, diamonds and bars as the action flow view.
    const size =
      fixedActionNodeSize({
        ...shape,
        isBar: control === 'fork' || control === 'join',
        isMerge: control === 'merge',
        flowDir: 'TD',
      }) ?? STEP_SIZE
    // A control node the author did not name has no label.
    const anonymous = !!control && isAnonymousControl({ name: semantic[artifactId]?.name ?? step.label })
    return {
      id: step.id,
      type: 'action',
      position: { x: 0, y: 0 },
      data: {
        label: anonymous ? '' : step.label,
        kind: step.kind,
        artifactId,
        ...shape,
        ...(control ? { controlKind: control } : {}),
        flowDir: 'TD' as const,
        viewMode: 'light' as const,
      },
      style: { width: size.width, height: size.height },
    }
  })

  const nodeIds = new Set(nodes.map((n) => n.id))
  const edges: Edge[] = []
  for (const s of successions) {
    if (!s.sourceId || !s.targetId) continue
    if (!nodeIds.has(s.sourceId) || !nodeIds.has(s.targetId)) continue
    edges.push({
      id: s.id,
      source: s.sourceId,
      target: s.targetId,
      label: s.isElse ? '[else]' : s.guard ? `[${s.guard}]` : s.name.startsWith('succ') ? undefined : s.name,
      markerEnd: { type: MarkerType.ArrowClosed },
    })
  }
  // Vertical chain edges when succession missing (expanded case steps)
  for (let i = 0; i < ordered.length - 1; i++) {
    const a = ordered[i]
    const b = ordered[i + 1]
    if (edges.some((e) => e.source === a.id && e.target === b.id)) continue
    if (a.kind === 'performCase' || b.id.startsWith('exp:')) {
      edges.push({
        id: `flow-${a.id}-${b.id}`,
        source: a.id,
        target: b.id,
        markerEnd: { type: MarkerType.ArrowClosed },
      })
    }
  }

  const hinted = hintBranches(nodes, edges, branchHints(successions))
  const positions = layoutFlowTopDown(nodes, hinted, start?.id, {
    centerX: COL_CX,
    top: TOP_Y,
    rowGap: ROW_GAP,
    laneGap: LANE_GAP,
  })
  // Bars are stretched over their branches.
  const bars = stretchBars(nodes, hinted, positions, 'TD')
  const placed = nodes.map((n) => ({
    ...n,
    position: bars[n.id] ? { x: bars[n.id].x, y: bars[n.id].y } : (positions[n.id] ?? n.position),
    ...(bars[n.id] ? { style: { ...n.style, width: bars[n.id].width, height: bars[n.id].height } } : {}),
  }))
  return { params, nodes: placed, edges: orientFlowPorts(placed, hinted, start?.id), actionLinks }
}

function isDecision(n: Node | undefined): boolean {
  return !!(n?.data as { isDecision?: boolean } | undefined)?.isDecision
}

/**
 * `then if g then a else b` names its branches if_g_yes / if_g_else; a decide with
 * `if g then a; else b;` has guarded branches, hinted by `guarded`.
 */
function hintBranches(nodes: Node[], edges: Edge[], guarded: Map<string, 'yes' | 'no'>): Edge[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  return edges.map((e) => {
    if (!isDecision(byId.get(e.source))) return e
    const hint = guarded.get(e.id)
    if (hint) return { ...e, sourceHandle: hint }
    const name = String(e.label ?? e.id)
    if (/_yes$/i.test(name)) return { ...e, sourceHandle: 'yes', label: 'yes' }
    if (/_else$/i.test(name)) return { ...e, sourceHandle: 'no', label: 'else' }
    if (/_no$/i.test(name)) return { ...e, sourceHandle: 'no', label: 'no' }
    return e
  })
}

/**
 * Top-down ports: in at the top, out at the bottom; decision branches as in
 * the action flow (yes left, else right). A loop back leaves on the right and
 * enters the earlier step on its right side, drawn as a step line beside the
 * column; the one other branch of a looping decision then goes straight down.
 */
function orientFlowPorts(nodes: Node[], hinted: Edge[], startId: string | undefined): Edge[] {
  return routeFlowLoops(
    nodes,
    orientEdgeHandles(hinted, 'TD', nodes),
    feedbackEdgeIds(hinted, startId),
    'TD',
  )
}

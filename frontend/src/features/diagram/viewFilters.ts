import type {
  SemanticElement,
  ViewPayload,
  ViewFilterMatchField,
  ViewFilterMode,
  ViewFilterRow,
  VisualizationEdge,
  VisualizationNode,
} from '../../api'
import { matchName } from './namePattern'
import { isRelationElement, isRelationKind } from './relationKinds'

export type { ViewFilterMatchField, ViewFilterMode, ViewFilterRow }

export type FilteredVisualization = {
  nodes: Record<string, VisualizationNode>
  edges: Record<string, VisualizationEdge>
}

function stereotypeText(el: SemanticElement): string {
  return (el.metadataKeywords || []).join(', ')
}

function lastSegment(name: string): string {
  const i = name.lastIndexOf('::')
  return i >= 0 ? name.slice(i + 2) : name
}

/**
 * Names an element is "of type": the written typeRef, its last segment and the
 * names (and qualified names) along the typeTargetId chain. Where a link in
 * the chain did not resolve, the written typeRef of that definition is used.
 * The element's own name is not included.
 */
export function typeNames(
  el: SemanticElement,
  lookup: Record<string, SemanticElement>,
): string[] {
  const names: string[] = []
  const add = (n: string | null | undefined) => {
    if (n && !names.includes(n)) names.push(n)
  }
  if (el.typeRef) {
    add(el.typeRef)
    add(lastSegment(el.typeRef))
  }
  const seen = new Set<string>([el.id])
  let id = el.typeTargetId
  while (id && !seen.has(id)) {
    seen.add(id)
    const def = lookup[id]
    if (!def) break
    add(def.name)
    add(def.id)
    id = def.typeTargetId
    if (!id && def.typeRef) {
      // The definition's own type did not resolve: use the written reference.
      add(def.typeRef)
      add(lastSegment(def.typeRef))
    }
  }
  return names
}

type TypeNamesOf = (el: SemanticElement) => string[]

function matchesPattern(
  el: SemanticElement,
  field: ViewFilterMatchField,
  pattern: string,
  typesOf: TypeNamesOf,
): boolean {
  const p = pattern || '*'
  const byType = () => {
    const names = typesOf(el)
    return names.length ? names.some((n) => matchName(p, n)) : matchName(p, '')
  }
  if (field === 'type') return byType()
  if (field === 'stereotype') {
    const keywords = el.metadataKeywords || []
    if (!keywords.length) return matchName(p, '')
    return keywords.some((kw) => matchName(p, kw)) || matchName(p, stereotypeText(el))
  }
  if (field === 'any') {
    if (matchName(p, el.name)) return true
    const keywords = el.metadataKeywords || []
    if (keywords.some((kw) => matchName(p, kw)) || matchName(p, stereotypeText(el))) {
      return true
    }
    return typesOf(el).some((n) => matchName(p, n))
  }
  // Unknown field: acts as name, like the backend.
  return matchName(p, el.name)
}

/**
 * Hide artefacts matching enabled filters (kind + field/pattern glob).
 * Relations whose endpoints are hidden are also removed. Ports under a
 * hidden part are removed. Hidden ids are stripped from children lists.
 */
export function applyViewFilters(
  semantic: Record<string, SemanticElement>,
  visualization: FilteredVisualization,
  filters: ViewFilterRow[],
  opts?: {
    modelSemantic?: Record<string, SemanticElement>
    /** Expose roots; a "show only" row keeps those that are not of its kind. */
    keepIds?: Iterable<string>
  },
): {
  semantic: Record<string, SemanticElement>
  visualization: FilteredVisualization
} {
  const active = filters.filter((f) => f.enabled)
  if (!active.length) {
    return { semantic, visualization }
  }

  const hidden = new Set<string>()
  const lookup = { ...opts?.modelSemantic, ...semantic }
  const typeCache = new Map<string, string[]>()
  const typesOf: TypeNamesOf = (el) => {
    let names = typeCache.get(el.id)
    if (!names) {
      names = typeNames(el, lookup)
      typeCache.set(el.id, names)
    }
    return names
  }

  const matchesRow = (el: SemanticElement, f: ViewFilterRow): boolean => {
    if (f.kind !== el.kind) return false
    const field: ViewFilterMatchField = f.matchField || 'name'
    return matchesPattern(el, field, f.namePattern || '*', typesOf)
  }
  const excludeRows = active.filter((f) => f.mode !== 'include')
  const includeRows = active.filter((f) => f.mode === 'include')
  const includeKinds = new Set(includeRows.map((f) => f.kind))

  // Exclude rows hide what they match.
  for (const el of Object.values(semantic)) {
    if (excludeRows.some((f) => matchesRow(el, f))) hidden.add(el.id)
  }

  // Include rows hide elements of their kind that match none of them, except
  // the matches, their ancestors and the kept ids.
  if (includeRows.length) {
    // An expose root is protected only when it is not of an included kind:
    // containers stay, but a root the row targets must match like any other.
    const spared = new Set<string>()
    for (const id of opts?.keepIds ?? []) {
      const root = semantic[id]
      if (!root || !includeKinds.has(root.kind)) spared.add(id)
    }
    for (const el of Object.values(semantic)) {
      if (!includeKinds.has(el.kind)) continue
      if (!includeRows.some((f) => f.kind === el.kind && matchesRow(el, f))) continue
      const seenUp = new Set<string>()
      let cur: SemanticElement | undefined = el
      while (cur && !seenUp.has(cur.id)) {
        seenUp.add(cur.id)
        spared.add(cur.id)
        cur = cur.parentId ? semantic[cur.parentId] : undefined
      }
    }
    for (const el of Object.values(semantic)) {
      if (includeKinds.has(el.kind) && !spared.has(el.id)) hidden.add(el.id)
    }
  }

  // Hide ports under hidden parents (and nested children)
  let grew = true
  while (grew) {
    grew = false
    for (const el of Object.values(semantic)) {
      if (hidden.has(el.id)) continue
      if (el.parentId && hidden.has(el.parentId)) {
        hidden.add(el.id)
        grew = true
      }
    }
  }

  // Hide relations that match or whose ends are hidden
  for (const el of Object.values(semantic)) {
    if (hidden.has(el.id)) continue
    if (
      !isRelationElement(el) &&
      !isRelationKind(el.kind) &&
      el.kind !== 'message' &&
      el.kind !== 'transition' &&
      el.kind !== 'succession'
    ) {
      continue
    }
    const src = el.sourceId
    const tgt = el.targetId
    if ((src && hidden.has(src)) || (tgt && hidden.has(tgt))) {
      hidden.add(el.id)
    }
  }

  if (!hidden.size) {
    return { semantic, visualization }
  }

  const nextSemantic: Record<string, SemanticElement> = {}
  for (const [id, el] of Object.entries(semantic)) {
    if (hidden.has(id)) continue
    nextSemantic[id] = {
      ...el,
      children: el.children.filter((c) => !hidden.has(c)),
    }
  }

  const nextNodes: Record<string, VisualizationNode> = {}
  for (const [id, n] of Object.entries(visualization.nodes)) {
    if (!hidden.has(id)) nextNodes[id] = n
  }
  const nextEdges: Record<string, VisualizationEdge> = {}
  for (const [id, e] of Object.entries(visualization.edges)) {
    if (!hidden.has(id)) nextEdges[id] = e
  }

  return {
    semantic: nextSemantic,
    visualization: { nodes: nextNodes, edges: nextEdges },
  }
}

/** Unique kinds present in the view semantic (for filter dropdowns). */
export function kindsInSemantic(
  semantic: Record<string, SemanticElement>,
): string[] {
  const kinds = new Set<string>()
  for (const el of Object.values(semantic)) {
    kinds.add(el.kind)
  }
  return [...kinds].sort()
}

/**
 * Apply the view's saved filter rows to its payload. `modelSemantic` lets the
 * type chain resolve definitions that are not part of the view.
 */
export function filterViewPayload(
  view: ViewPayload,
  modelSemantic?: Record<string, SemanticElement>,
): ViewPayload {
  const filtered = applyViewFilters(
    view.semantic,
    view.visualization,
    view.viewFilters || [],
    { modelSemantic, keepIds: view.exposeRootIds },
  )
  return {
    ...view,
    semantic: filtered.semantic,
    visualization: filtered.visualization,
  }
}

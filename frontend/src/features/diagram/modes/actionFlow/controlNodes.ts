import type { SemanticElement } from '../../../../api'

/**
 * The control nodes of an activity flow: `fork`, `join`, `merge` and `decide`. The backend
 * sends them as actions whose `typeRef` is the kind; `start` and `done` are markers.
 */
export type ControlKind = 'fork' | 'join' | 'merge' | 'decide'

/** `decision` and `condition` are older names of decide. */
export function controlKind(el: Pick<SemanticElement, 'typeRef'>): ControlKind | null {
  // As the backend: fork, join and merge are exact (`action a : Fork` is a user type).
  const type = el.typeRef || ''
  if (type === 'fork' || type === 'join' || type === 'merge') return type
  const t = type.toLowerCase()
  if (t === 'decide' || t === 'decision' || t === 'condition') return 'decide'
  return null
}

/** The start and done markers, by name or type. */
export function isMarker(el: Pick<SemanticElement, 'name' | 'typeRef'>): boolean {
  const lower = el.name.toLowerCase()
  const t = (el.typeRef || '').toLowerCase()
  return lower === 'start' || t === 'start' || lower === 'done' || lower === 'end' || lower === 'stop' || t === 'done'
}

/** A control node the author did not name (`then fork;` is `fork1`): it has no label. */
export function isAnonymousControl(el: Pick<SemanticElement, 'name'>): boolean {
  return /^(fork|join|merge|decide)\d+$/.test(el.name)
}

/**
 * The branch hint of each guarded succession out of a decide, which the lanes and the
 * handles are read from: the first guarded branch is yes and the else branch is no. With
 * no else, the second of exactly two guarded branches is no. Others get none.
 */
export function branchHints(successions: SemanticElement[]): Map<string, 'yes' | 'no'> {
  const bySource = new Map<string, SemanticElement[]>()
  for (const s of successions) {
    if (!s.sourceId || (!s.guard && !s.isElse)) continue
    bySource.set(s.sourceId, [...(bySource.get(s.sourceId) || []), s])
  }
  const hints = new Map<string, 'yes' | 'no'>()
  for (const branches of bySource.values()) {
    const guarded = branches.filter((s) => !s.isElse)
    const other = branches.find((s) => s.isElse)
    if (guarded[0]) hints.set(guarded[0].id, 'yes')
    if (other) hints.set(other.id, 'no')
    else if (guarded.length === 2) hints.set(guarded[1].id, 'no')
  }
  return hints
}

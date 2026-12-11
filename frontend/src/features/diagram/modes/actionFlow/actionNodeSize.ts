/**
 * Sizes of the fixed shapes of an activity diagram, shared by the action flow
 * view and the use case flow dialog so both draw them alike.
 */

/** Diameter of the start and done circles. */
export const PSEUDO_NODE_SIZE = 28

/** Box of a decision diamond; its tips sit at the middle of each side. */
export const DECISION_NODE_SIZE = { width: 120, height: 80 }

/** Box of a merge diamond: it has no label, so it is smaller than a decision. */
export const MERGE_NODE_SIZE = { width: 48, height: 48 }

/** Thickness of a fork or join bar, across its length. */
export const BAR_THICKNESS = 8
/** A bar is at least this long; layout stretches it over its branches. */
export const BAR_MIN_LENGTH = 80
/** A saved bar size shorter than this is no length of a bar. */
const BAR_SAVED_MIN = 40

export type ActionNodeShape = {
  isStart?: boolean
  isDone?: boolean
  isDecision?: boolean
  /** A fork or join: a thick bar across the flow, `span` long. */
  isBar?: boolean
  isMerge?: boolean
  flowDir?: 'TD' | 'LR'
  span?: number
}

/** A box this thin, or this much longer than wide, is a bar (a little more than BAR_THICKNESS). */
const BAR_THIN = BAR_THICKNESS + 4
const BAR_ASPECT = 4

/**
 * The direction a saved box of a fork or join says its flow has: TD for a wide bar, LR for a tall
 * one. Null for a box that is no bar (a view saved before bars drew them as a diamond or a box).
 */
export function barDirection(box: { width?: number; height?: number } | undefined): 'TD' | 'LR' | null {
  const { width = 0, height = 0 } = box ?? {}
  const short = Math.min(width, height)
  const long = Math.max(width, height)
  if (!short || long === short || (short > BAR_THIN && long < BAR_ASPECT * short)) return null
  return width > height ? 'TD' : 'LR'
}

/** The length of a bar from a size saved with the view, or undefined when it holds none. */
export function savedBarSpan(saved: { width?: number; height?: number } | undefined): number | undefined {
  const length = Math.max(saved?.width ?? 0, saved?.height ?? 0)
  return length >= BAR_SAVED_MIN ? length : undefined
}

/**
 * Size of a start, done, decision, merge or bar node: always this one, never a saved
 * size, so an old wide layout still draws start and done as circles. Null for
 * an action box, whose size the caller picks.
 */
export function fixedActionNodeSize(
  shape: ActionNodeShape,
): { width: number; height: number } | null {
  if (shape.isStart || shape.isDone) {
    return { width: PSEUDO_NODE_SIZE, height: PSEUDO_NODE_SIZE }
  }
  if (shape.isBar) {
    // Across the flow: wide in TD, tall in LR. Only the length is ever saved.
    const length = Math.max(BAR_MIN_LENGTH, shape.span ?? 0)
    return shape.flowDir === 'TD'
      ? { width: length, height: BAR_THICKNESS }
      : { width: BAR_THICKNESS, height: length }
  }
  if (shape.isMerge) return { ...MERGE_NODE_SIZE }
  if (shape.isDecision) return { ...DECISION_NODE_SIZE }
  return null
}

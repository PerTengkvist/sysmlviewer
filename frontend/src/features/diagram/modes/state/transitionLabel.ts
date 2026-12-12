/** The fields of a transition that make up its label. */
export type TransitionLabelFields = {
  name: string
  trigger?: string | null
  guard?: string | null
  effect?: string | null
}

/** A machine-generated name (`t1`) says nothing, so it is not drawn. */
const isGeneratedName = (name: string) => /^t\d+$/.test(name)

/**
 * `trigger [guard] / effect`, with the parts that are present. Without any of them the
 * transition's own name is used, except for a generated name (`tN`) and the edge out of the
 * initial state (`fromInitial`, whose name `entry_<Target>` is generated), which give ''.
 */
export function transitionLabel(tr: TransitionLabelFields, fromInitial = false): string {
  const parts: string[] = []
  if (tr.trigger) parts.push(tr.trigger)
  if (tr.guard) parts.push(`[${tr.guard}]`)
  if (tr.effect) parts.push(`/ ${tr.effect}`)
  if (parts.length > 0) return parts.join(' ')
  return fromInitial || isGeneratedName(tr.name) ? '' : tr.name
}

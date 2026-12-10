import { useMemo } from 'react'
import type { SemanticElement, ViewFilterMode, ViewFilterRow } from '../../api'
import { kindsInSemantic, type ViewFilterMatchField } from './viewFilters'
import { useDialogDraft } from './dialogDraft'

type Props = {
  open: boolean
  filters: ViewFilterRow[]
  semantic: Record<string, SemanticElement>
  onChange: (filters: ViewFilterRow[]) => void
  onClose: () => void
}

const MATCH_FIELDS: ViewFilterMatchField[] = [
  'name',
  'stereotype',
  'type',
  'any',
]

function newFilterId(): string {
  return `vf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function newFilterRow(kind: string): ViewFilterRow {
  return {
    id: newFilterId(),
    kind,
    mode: 'exclude',
    matchField: 'name',
    namePattern: '*',
    enabled: false,
  }
}

export function ViewFilterDialog({
  open,
  filters,
  semantic,
  onChange,
  onClose,
}: Props) {
  const kinds = useMemo(() => kindsInSemantic(semantic), [semantic])
  // Saved rows seed the draft when the dialog opens; while it is open, an
  // echo of an older save must never replace what is being typed.
  const [draft, setDraft] = useDialogDraft(open, filters)

  if (!open) return null

  const updateRow = (id: string, patch: Partial<ViewFilterRow>) => {
    const next = draft.map((r) => (r.id === id ? { ...r, ...patch } : r))
    setDraft(next)
    onChange(next)
  }

  const addRow = () => {
    const next = [...draft, newFilterRow(kinds[0] || 'part')]
    setDraft(next)
    onChange(next)
  }

  /** Typing only edits the draft; the pattern is saved on blur or Enter. */
  const editPattern = (id: string, namePattern: string) => {
    setDraft(draft.map((r) => (r.id === id ? { ...r, namePattern } : r)))
  }
  const savePattern = () => onChange(draft)

  const removeRow = (id: string) => {
    const next = draft.filter((r) => r.id !== id)
    setDraft(next)
    onChange(next)
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog modal-view-filter"
        role="dialog"
        aria-label="Filter artefacts in view"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-header">
          <h2>Filter artefacts in view</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="modal-body">
          <p className="muted settings-note">
            Mode <em>hide</em> removes matching artefacts (and relations to them)
            from this view. Mode <em>show only</em> keeps matching artefacts and
            hides the others, but only limits the selected artefact kind: other
            kinds are not filtered by the row, but go with a hidden owner or
            end. Ancestors of a match stay, and so do the view&apos;s root
            elements of other kinds, but a root of the row&apos;s kind must match.
            Hide wins over show only. Pattern <code>*</code> is a wildcard and must match the whole
            value. Field chooses what the pattern is compared with: name,
            stereotype, type, or any of them. Type compares with what an
            element is typed by or specializes (<code>: T</code>, or{' '}
            <code>:&gt; T</code> on a definition) and the definitions T
            specializes, not the element&apos;s own name. <code>Function</code>{' '}
            therefore hides <code>part def Security :&gt; Function</code> and
            the parts typed by Security, but not the definition Function
            itself, and not FunctionNode (use <code>Function*</code>).
          </p>
          <table className="requirement-table">
            <thead>
              <tr>
                <th>Mode</th>
                <th>Artefact</th>
                <th>Field</th>
                <th>Pattern</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {draft.map((row) => (
                <tr key={row.id}>
                  <td>
                    <select
                      value={row.mode || 'exclude'}
                      onChange={(e) =>
                        updateRow(row.id, {
                          mode: e.target.value as ViewFilterMode,
                        })
                      }
                      aria-label="Filter mode"
                    >
                      <option value="exclude">hide</option>
                      <option value="include">show only</option>
                    </select>
                  </td>
                  <td>
                    <select
                      value={row.kind}
                      onChange={(e) =>
                        updateRow(row.id, { kind: e.target.value })
                      }
                      aria-label="Artefact kind"
                    >
                      {!kinds.includes(row.kind) && (
                        <option value={row.kind}>{row.kind}</option>
                      )}
                      {kinds.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      value={row.matchField || 'name'}
                      onChange={(e) =>
                        updateRow(row.id, {
                          matchField: e.target.value as ViewFilterMatchField,
                        })
                      }
                      aria-label="Match field"
                    >
                      {MATCH_FIELDS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      className="inline-edit"
                      value={row.namePattern}
                      onChange={(e) => editPattern(row.id, e.target.value)}
                      onBlur={savePattern}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') savePattern()
                      }}
                      aria-label="Filter pattern"
                    />
                  </td>
                  <td>
                    <label>
                      <input
                        type="checkbox"
                        checked={row.enabled}
                        onChange={(e) =>
                          updateRow(row.id, { enabled: e.target.checked })
                        }
                        aria-label="Filter status"
                      />{' '}
                      on
                    </label>
                  </td>
                  <td>
                    <button type="button" onClick={() => removeRow(row.id)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" onClick={addRow} aria-label="Add filter row">
            +
          </button>
        </div>
      </div>
    </div>
  )
}

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ViewFilterRow } from '../../api'
import { ViewFilterDialog, newFilterRow } from './ViewFilterDialog'

const noop = () => {}

function render(filters: ViewFilterRow[] = []) {
  return renderToStaticMarkup(
    createElement(ViewFilterDialog, {
      open: true,
      filters,
      semantic: {},
      onChange: noop,
      onClose: noop,
    }),
  )
}

const row = (matchField?: ViewFilterRow['matchField']): ViewFilterRow => ({
  id: 'r1',
  kind: 'part',
  matchField,
  namePattern: 'Function',
  enabled: true,
})

function fieldSelect(html: string): string {
  return html.match(/<select[^>]*aria-label="Match field"[^>]*>.*?<\/select>/s)?.[0] ?? ''
}

describe('ViewFilterDialog field', () => {
  it('offers name, stereotype, type and any', () => {
    const options = [...fieldSelect(render([row()])).matchAll(/<option value="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(options).toEqual(['name', 'stereotype', 'type', 'any'])
  })

  it('a saved type row selects type', () => {
    expect(fieldSelect(render([row('type')]))).toMatch(
      /<option value="type" selected=""/,
    )
  })

  it('help text mentions type', () => {
    const html = render()
    expect(html).toMatch(/Type compares with what an element is typed by or specializes/)
    expect(html).toMatch(/not the element&#x27;s own name/)
  })
})

function modeSelect(html: string): string {
  return html.match(/<select[^>]*aria-label="Filter mode"[^>]*>.*?<\/select>/s)?.[0] ?? ''
}

describe('ViewFilterDialog mode', () => {
  it('each row has a mode select with hide and show only', () => {
    const sel = modeSelect(render([row()]))
    expect(sel).toMatch(/<option value="exclude"[^>]*>hide<\/option>/)
    expect(sel).toMatch(/<option value="include"[^>]*>show only<\/option>/)
  })

  it('a legacy row without mode shows hide', () => {
    expect(modeSelect(render([row()]))).toMatch(/<option value="exclude" selected=""/)
  })

  it('a saved include row selects show only', () => {
    expect(modeSelect(render([{ ...row(), mode: 'include' }]))).toMatch(
      /<option value="include" selected=""/,
    )
  })

  it('Mode is the first column', () => {
    expect(render()).toMatch(/<th>Mode<\/th><th>Artefact<\/th>/)
  })

  it('newFilterRow defaults to exclude, name, * and disabled', () => {
    const r = newFilterRow('part')
    expect(r).toMatchObject({
      kind: 'part',
      matchField: 'name',
      namePattern: '*',
      enabled: false,
    })
    expect(r.mode ?? 'exclude').toBe('exclude')
    expect(r.id).toMatch(/^vf-/)
  })

  it('the dialog is titled Filter artefacts in view', () => {
    const html = render()
    expect(html).toMatch(/aria-label="Filter artefacts in view"/)
    expect(html).toMatch(/<h2>Filter artefacts in view<\/h2>/)
  })

  it('help text explains show only per kind', () => {
    const html = render()
    expect(html).toMatch(/show only/i)
    expect(html).toMatch(/only limits the selected artefact kind/)
    expect(html).toMatch(/not filtered by the row, but go with a hidden owner or end/)
    expect(html).toMatch(/ancestors/i)
    expect(html).toMatch(/a root of the row&#x27;s kind must match/)
  })
})

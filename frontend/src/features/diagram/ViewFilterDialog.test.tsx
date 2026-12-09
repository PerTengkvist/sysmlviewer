import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ViewFilterRow } from '../../api'
import { ViewFilterDialog } from './ViewFilterDialog'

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

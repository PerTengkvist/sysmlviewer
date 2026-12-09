import { expect, test } from '@playwright/test'
import { exampleProjectFile, openProject } from './helpers/diagram'

/**
 * Statements the parser skips are reported with their line: a count next to the file in the
 * file tree (all lines as its tooltip) and the "Parse warnings" list under the file's text.
 */

test.beforeEach(async ({ page }) => {
  await openProject(page, exampleProjectFile('diagrams'))
  await page.goto('/')
  await page.getByRole('button', { name: 'Files', exact: true }).click()
})

const fileRow = (page: import('@playwright/test').Page, name: string) =>
  page.locator('.file-tree-item', { has: page.locator('.tree-label', { hasText: name }) })

test('the file tree counts the warnings of a file', async ({ page }) => {
  const row = fileRow(page, 'hbox.sysml')
  await expect(row.locator('.file-warnings-inline')).toHaveText('3', { timeout: 60_000 })
  const tip = (await row.locator('.file-warnings-inline').getAttribute('title')) ?? ''
  expect(tip).toContain("line 3: 'in' ignored in alpha subset")
  expect(tip).toContain("line 4: 'out' ignored in alpha subset")
  expect(tip).toContain('line 47: unsupported filter expression')
  await expect(fileRow(page, 'state_machine.sysml').locator('.file-warnings-inline')).toHaveCount(0)
})

test('the text view lists the parse warnings with their lines', async ({ page }) => {
  await fileRow(page, 'hbox.sysml').locator('.tree-label').click()
  const box = page.locator('.parse-warnings')
  await expect(box.getByRole('heading', { name: 'Parse warnings' })).toBeVisible()
  await expect(box.locator('li')).toHaveCount(3)
  await expect(box.getByText("line 3: 'in' ignored in alpha subset")).toBeVisible()
  await expect(box.getByText("line 4: 'out' ignored in alpha subset")).toBeVisible()
})

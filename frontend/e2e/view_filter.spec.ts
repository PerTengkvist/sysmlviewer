import { expect, test, type Page } from '@playwright/test'
import { exampleProjectFile, openProject, openView } from './helpers/diagram'

/**
 * Typing a pattern in the view filter must keep every character: each save
 * echoes back while the user is still typing, and that echo used to reset the
 * field to an older value.
 */

const VIEW = 'UseCasesExample::UseCasesStructureView'
const FUNCTIONS_VIEW = 'Functions::FunctionsView'

/** Replace the saved filter rows of a view through the API. */
async function setViewFilters(
  page: Page,
  projectId: string,
  viewId: string,
  viewFilters: unknown[],
) {
  const res = await page.request.patch(`/api/projects/${projectId}/visualization`, {
    data: { viewId, viewFilters },
  })
  expect(res.ok(), `patch visualization failed: ${res.status()}`).toBeTruthy()
}

async function openFilterDialog(page: Page, view: string = VIEW) {
  const button = page.getByRole('button', { name: 'view-filter' })
  if (!(await button.isVisible().catch(() => false))) {
    await page.locator(`.tree-label[title="${view}"]`).first().click()
  }
  await button.click()
  const dlg = page.getByRole('dialog', { name: 'Filter artefacts in view' })
  await dlg.waitFor()
  return dlg
}

test('a typed pattern is kept and saved', async ({ page }) => {
  await openProject(page, exampleProjectFile('diagrams'))
  await openView(page, VIEW)
  const dlg = await openFilterDialog(page)
  await dlg.getByRole('button', { name: 'Add filter row' }).click()
  await dlg.getByLabel('Artefact kind').last().selectOption('useCase')
  const pattern = dlg.getByLabel('Filter pattern').last()
  await pattern.fill('')
  await pattern.pressSequentially('Login*', { delay: 0 })
  await page.waitForTimeout(1000)
  await expect(pattern).toHaveValue('Login*')
  await dlg.getByLabel('Filter status').last().check()
  await dlg.getByRole('button', { name: 'Close' }).click()
  await expect(
    page.locator('.react-flow__node[data-id="UseCasesExample::Login"]'),
  ).toHaveCount(0)

  await openView(page, VIEW)
  const again = await openFilterDialog(page)
  await expect(again.getByLabel('Filter pattern').last()).toHaveValue('Login*')
  await expect(
    page.locator('.react-flow__node[data-id="UseCasesExample::Login"]'),
  ).toHaveCount(0)
})

test.describe('type field', () => {
  let projectId = ''

  test.beforeEach(async ({ page }) => {
    projectId = await openProject(page, exampleProjectFile('electric_car'))
    await setViewFilters(page, projectId, FUNCTIONS_VIEW, [])
  })

  test.afterEach(async ({ page }) => {
    await setViewFilters(page, projectId, FUNCTIONS_VIEW, [])
  })

  test('a type row hides the parts typed by a definition', async ({ page }) => {
    await openView(page, FUNCTIONS_VIEW)
    const security = page.locator('.react-flow__node[data-id="Functions::Security"]')
    await expect(security).toHaveCount(1)

    const dlg = await openFilterDialog(page, FUNCTIONS_VIEW)
    await dlg.getByRole('button', { name: 'Add filter row' }).click()
    await dlg.getByLabel('Artefact kind').last().selectOption('part')
    await dlg.getByLabel('Match field').last().selectOption('type')
    const pattern = dlg.getByLabel('Filter pattern').last()
    await pattern.fill('Function')
    const saved = page.waitForResponse(
      (r) => r.url().includes('/visualization') && r.request().method() === 'PATCH',
    )
    await pattern.blur()
    await saved
    const enabled = page.waitForResponse(
      (r) => r.url().includes('/visualization') && r.request().method() === 'PATCH',
    )
    await dlg.getByLabel('Filter status').last().check()
    await enabled
    await dlg.getByRole('button', { name: 'Close' }).click()

    await expect(security).toHaveCount(0)
    await expect(
      page.locator('.react-flow__node[data-id="Functions::Function"]'),
    ).toHaveCount(1)

    await openView(page, FUNCTIONS_VIEW)
    const again = await openFilterDialog(page, FUNCTIONS_VIEW)
    await expect(again.getByLabel('Match field').last()).toHaveValue('type')
    await expect(again.getByLabel('Filter pattern').last()).toHaveValue('Function')
    await expect(
      page.locator('.react-flow__node[data-id="Functions::Security"]'),
    ).toHaveCount(0)
  })

  test('a show-only type row keeps only the functions', async ({ page }) => {
    // An Energy dependency between two functions, taken from the view payload.
    const payload = await (
      await page.request.get(
        `/api/projects/${projectId}/views/${encodeURIComponent(FUNCTIONS_VIEW)}`,
        { params: { levels: 5 } },
      )
    ).json()
    const energy = Object.values<{ id: string; kind: string; metadataKeywords?: string[] }>(
      payload.semantic,
    ).find((e) => e.kind === 'dependency' && e.metadataKeywords?.includes('Energy'))
    expect(energy, 'an Energy dependency in FunctionsView').toBeTruthy()

    await openView(page, FUNCTIONS_VIEW)
    const dlg = await openFilterDialog(page, FUNCTIONS_VIEW)
    await dlg.getByRole('button', { name: 'Add filter row' }).click()
    await dlg.getByLabel('Filter mode').last().selectOption('include')
    await dlg.getByLabel('Artefact kind').last().selectOption('part')
    await dlg.getByLabel('Match field').last().selectOption('type')
    const pattern = dlg.getByLabel('Filter pattern').last()
    await pattern.fill('Function')
    const saved = page.waitForResponse(
      (r) => r.url().includes('/visualization') && r.request().method() === 'PATCH',
    )
    await pattern.blur()
    await saved
    const enabled = page.waitForResponse(
      (r) => r.url().includes('/visualization') && r.request().method() === 'PATCH',
    )
    await dlg.getByLabel('Filter status').last().check()
    await enabled
    await dlg.getByRole('button', { name: 'Close' }).click()

    const node = (id: string) => page.locator(`.react-flow__node[data-id="${id}"]`)
    await expect(node('Functions::Security')).toHaveCount(1)
    await expect(node('Functions::Charging')).toHaveCount(1)
    await expect(node('Functions::Function')).toHaveCount(0)
    await expect(node('Functions::FunctionNode')).toHaveCount(0)
    await expect(page.locator(`[data-testid="rf__edge-${energy!.id}"]`)).toHaveCount(1)

    await openView(page, FUNCTIONS_VIEW)
    const again = await openFilterDialog(page, FUNCTIONS_VIEW)
    await expect(again.getByLabel('Filter mode').last()).toHaveValue('include')
  })
})

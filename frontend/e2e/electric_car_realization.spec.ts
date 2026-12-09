import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { exampleProjectFile, openProject } from './helpers/diagram'

/**
 * The electric car draws its realization (plan 2, phase C): the white-box activity of
 * StartVehicle (FunctionTraceability::StartVehicleRealizationView), with its lanes per
 * function node and per logical part. Smoke test: the view opens, has the frozen lanes and no
 * step is marked unrealized. Lane order is whatever the layout gives, so lanes are compared as sets.
 */

const VIEW = 'FunctionTraceability::StartVehicleRealizationView'
const DRIVER = 'UseCases::Driving::StartVehicle::Driver'
const SEC = 'Functions::Security'
const WHITEBOX = [
  DRIVER,
  `${SEC}::authenticate`,
  `${SEC}::immobilizer`,
  `${SEC}::powerControl`,
  'Functions::DriverFeedback::driverInformation',
]
const LOGICAL = [
  DRIVER,
  'LogicalArchitecture::Car::vehicleController',
  'LogicalArchitecture::Car::instrumentCluster',
]

const modeButton = (mode: string) => `[data-lane-mode="${mode}"]`

/** Lane ids as drawn, left to right, without the lane for steps nobody realizes. */
async function realizedLanes(page: Page): Promise<string[]> {
  const lanes = await page.locator('.react-flow__node-lane').evaluateAll((els) =>
    els.map((el) => ({
      id: el.querySelector('.rlane')?.getAttribute('data-lane-id') ?? '',
      x: el.getBoundingClientRect().x,
    })),
  )
  return lanes
    .sort((a, b) => a.x - b.x)
    .map((l) => l.id)
    .filter((id) => id !== 'system')
}

let projectId = ''

/** The lane mode and order are saved per view when the user changes them: start every test clean. */
async function saveLayout(request: APIRequestContext, layout: unknown) {
  const res = await request.patch(`/api/projects/${projectId}/visualization`, {
    data: { viewId: VIEW, structureNotation: 'sysmlv2', useCaseRealizationLayout: layout },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
}

test.afterEach(async ({ request }) => {
  await saveLayout(request, null)
})

test.beforeEach(async ({ page, request }) => {
  projectId = await openProject(page, exampleProjectFile('electric_car'))
  await saveLayout(request, null)
  await page.goto(`/?view=${encodeURIComponent(VIEW)}`)
  await expect(page.locator('.react-flow__node-lane').first()).toBeVisible({ timeout: 60_000 })
})

test('StartVehicleRealizationView is the use case realization, white box by default', async ({ page }) => {
  await expect(page.locator('.diagram-mode-badge')).toContainText('Use case realization')
  await expect(page.locator(`${modeButton('whitebox')}[aria-pressed="true"]`)).toBeVisible()
  const lanes = await realizedLanes(page)
  expect(lanes[0]).toBe(DRIVER)
  expect([...lanes].sort()).toEqual([...WHITEBOX].sort())
})

test('logical has a lane per logical part', async ({ page }) => {
  await page.locator(modeButton('logical')).click()
  await expect.poll(async () => [...(await realizedLanes(page))].sort()).toEqual([...LOGICAL].sort())
})

test('no step of the use case is marked unrealized', async ({ page }) => {
  await expect(page.locator('.react-flow__node .action-node').first()).toBeVisible()
  await expect(page.locator('.action-node.unrealized')).toHaveCount(0)
})

import { expect, test, type Page } from '@playwright/test'
import { exampleProjectFile, fitView, openProject, openView, viewportZoom } from './helpers/diagram'

/**
 * State machines in SysML v2 form: an initial state, entry/do/exit rows in the state nodes
 * and `trigger [guard] / effect` labels on the transitions (examples/diagrams/state_transitions.sysml).
 */

const LAMP = 'StateTransitions::LampModes'
const MODES = 'Dynamics::VehicleModes'
const node = (id: string) => `.react-flow__node[data-id="${id}"]`
const edge = (id: string) => `[data-testid="rf__edge-${id}"]`

/** The flow-space position React Flow gave a node (its translate transform). */
async function flowPosition(page: Page, id: string): Promise<{ x: number; y: number }> {
  const transform = await page.locator(node(id)).evaluate((el) => (el as HTMLElement).style.transform)
  const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(transform)
  expect(m, `transform of ${id}: ${transform}`).toBeTruthy()
  return { x: Number(m![1]), y: Number(m![2]) }
}

type Pt = { x: number; y: number }

/** Where an edge starts and ends, in screen coordinates. */
async function edgeEnds(page: Page, id: string): Promise<{ start: Pt; end: Pt }> {
  return page.locator(`${edge(id)} path.react-flow__edge-path`).first().evaluate((el) => {
    const path = el as unknown as SVGPathElement
    const m = path.getScreenCTM()!
    const at = (len: number) => {
      const p = path.getPointAtLength(len)
      return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f }
    }
    return { start: at(0), end: at(path.getTotalLength()) }
  })
}

type Box = { x: number; y: number; width: number; height: number }
async function boxOf(page: Page, selector: string): Promise<Box> {
  const b = await page.locator(selector).first().boundingBox()
  expect(b, selector).toBeTruthy()
  return b!
}
const near = (p: Pt, b: Box, tol = 8) =>
  p.x >= b.x - tol && p.x <= b.x + b.width + tol && p.y >= b.y - tol && p.y <= b.y + b.height + tol
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** The initial circle is drawn (filled, about 28 x 28) and the edge starts at it. */
async function expectVisibleInitial(page: Page, nodeId: string, edgeId: string) {
  const circle = `${node(nodeId)} .state-pseudo.initial`
  const bg = await page.locator(circle).evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(bg).not.toMatch(/^(transparent|rgba\(0, 0, 0, 0\))$/)
  const zoom = await viewportZoom(page)
  const box = await boxOf(page, circle)
  expect(box.width / zoom).toBeGreaterThan(24)
  expect(box.width / zoom).toBeLessThan(32)
  expect(box.height / zoom).toBeGreaterThan(24)
  expect(box.height / zoom).toBeLessThan(32)
  expect(near((await edgeEnds(page, edgeId)).start, box), 'the edge starts at the initial circle').toBe(true)
}

test('LampStateView: initial circle, full transition label, state actions and target transition', async ({ page }) => {
  await openProject(page, exampleProjectFile('diagrams'))
  await openView(page, 'StateTransitions::LampStateView')
  await fitView(page)
  const flow = page.locator('.react-flow')

  await expect(flow.locator('.state-pseudo.initial')).toHaveCount(1)
  await expect(flow.locator(edge(`${LAMP}::entry_Off`))).toHaveCount(1)
  await expectVisibleInitial(page, `${LAMP}::entry`, `${LAMP}::entry_Off`)
  // The edge from the initial circle is not labeled.
  await expect(flow.locator(`${edge(`${LAMP}::entry_Off`)} .react-flow__edge-text`)).toHaveCount(0)

  await expect(
    flow.locator('.react-flow__edge-text', { hasText: 'SwitchPressed [powerOk] / beep' }),
  ).toHaveCount(1)
  await expect(flow.locator('.react-flow__edge-text', { hasText: /^Timeout$/ })).toHaveCount(1)

  // The two labels between Off and On, and the nodes, do not overlap.
  const text = (t: string | RegExp) => flow.locator('.react-flow__edge-text', { hasText: t }).first()
  const full = (await text('SwitchPressed').boundingBox())!
  const timeout = (await text(/^Timeout$/).boundingBox())!
  expect(overlap(full, timeout), 'the two labels overlap').toBe(false)
  for (const name of ['Off', 'On']) {
    const nb = await boxOf(page, node(`${LAMP}::${name}`))
    expect(overlap(timeout, nb), `Timeout label over ${name}`).toBe(false)
    expect(overlap(full, nb), `long label over ${name}`).toBe(false)
  }

  const rows = await flow.locator(`${node(`${LAMP}::On`)} .state-action`).allInnerTexts()
  expect(rows.map((r) => r.replace(/\s+/g, ' ').trim())).toEqual([
    'entry / lightUp',
    'do / glow',
    'exit / cool',
  ])
  await expect(flow.locator(`${node(`${LAMP}::Off`)} .state-actions`)).toHaveCount(0)
  // The state actions are rows, not nodes of their own.
  await expect(flow.locator('.react-flow__node')).toHaveCount(3)
})

test('VehicleModesView: the initial circle leads to Locked and the six states keep their positions', async ({ page }) => {
  await openProject(page, exampleProjectFile('electric_car'))
  await openView(page, 'Dynamics::VehicleModesView')
  await fitView(page)
  const flow = page.locator('.react-flow')

  await expect(flow.locator('.state-pseudo.initial')).toHaveCount(1)
  await expect(flow.locator(edge(`${MODES}::entry_Locked`))).toHaveCount(1)
  await expectVisibleInitial(page, `${MODES}::entry`, `${MODES}::entry_Locked`)
  const locked = await boxOf(page, node(`${MODES}::Locked`))
  expect(near((await edgeEnds(page, `${MODES}::entry_Locked`)).end, locked), 'the edge ends at Locked').toBe(true)
  await expect(flow.locator('.react-flow__node')).toHaveCount(7)

  // Saved positions in examples/electric_car/state.json, as on main.
  const saved: Record<string, [number, number]> = {
    entry: [580, 102],
    Locked: [640, 80],
    Unlocked: [80, 260],
    Ready: [360, 260],
    Driving: [640, 260],
    Parked: [80, 440],
    Charging: [360, 440],
  }
  for (const [name, [x, y]] of Object.entries(saved)) {
    expect(await flowPosition(page, `${MODES}::${name}`), name).toEqual({ x, y })
  }
})

test('DoorStateView: four transitions named unlock, open, close and lock', async ({ page }) => {
  await openProject(page, exampleProjectFile('diagrams'))
  await openView(page, 'StateExample::DoorStateView')
  await fitView(page)
  const flow = page.locator('.react-flow')
  await expect(flow.locator('.react-flow__edge')).toHaveCount(4)
  const labels = await flow.locator('.react-flow__edge-text').allTextContents()
  expect(labels.map((l) => l.trim()).sort()).toEqual(['close', 'lock', 'open', 'unlock'])
  // Opposite transitions between the same states do not lie on top of each other.
  const lab = async (t: string) => (await flow.locator('.react-flow__edge-text', { hasText: t }).first().boundingBox())!
  expect(overlap(await lab('open'), await lab('close')), 'open / close labels').toBe(false)
  expect(overlap(await lab('unlock'), await lab('lock')), 'unlock / lock labels').toBe(false)
  await expect(flow.locator('.state-actions')).toHaveCount(0)
})

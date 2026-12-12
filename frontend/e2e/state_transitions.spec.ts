import { expect, test, type Page } from '@playwright/test'
import { exampleProjectFile, fitView, openProject, openView } from './helpers/diagram'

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

test('LampStateView: initial circle, full transition label, state actions and target transition', async ({ page }) => {
  await openProject(page, exampleProjectFile('diagrams'))
  await openView(page, 'StateTransitions::LampStateView')
  await fitView(page)
  const flow = page.locator('.react-flow')

  await expect(flow.locator('.state-pseudo.initial')).toHaveCount(1)
  await expect(flow.locator(edge(`${LAMP}::entry_Off`))).toHaveCount(1)
  // The edge from the initial circle is not labeled, and the circle is its source.
  await expect(flow.locator(`${edge(`${LAMP}::entry_Off`)} .react-flow__edge-text`)).toHaveCount(0)
  await expect(flow.locator(`${node(`${LAMP}::entry`)} .state-pseudo.initial`)).toHaveCount(1)

  await expect(
    flow.locator('.react-flow__edge-text', { hasText: 'SwitchPressed [powerOk] / beep' }),
  ).toHaveCount(1)
  await expect(flow.locator('.react-flow__edge-text', { hasText: /^Timeout$/ })).toHaveCount(1)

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
  await expect(flow.locator('.state-actions')).toHaveCount(0)
})

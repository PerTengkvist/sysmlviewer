import { expect, test, type Page } from '@playwright/test'
import { exampleProjectFile, fitView, openProject, openView } from './helpers/diagram'
import {
  FLOW_LOOPS_DRAG_VIEW,
  FLOW_LOOPS_ROOT,
  FLOW_LOOPS_VIEW,
  addFlowLoopsModel,
  boxOf,
  edgePath,
  nodeSel,
  pathReport,
  removeFlowLoopsModel,
  successions,
  type Box,
} from './helpers/flowLoopsModel'

/**
 * Activity flows with loops: a view without its own layout is laid out as a
 * flow (start first, done last, every forward edge along the flow), and the
 * loops return in a corridor beside the flow, outside the nodes they span.
 * Redraw: TD / LR do the same and keep the result.
 */

const STEPS = ['start', 'load', 'test', 'ok', 'ready', 'report', 'wait', 'retry', 'giveUp', 'more', 'done']
const LOOPS: [string, string][] = [['retry', 'load'], ['more', 'test']]

let ids: { projectId: string; fileId: string }

test.beforeAll(async ({ request }) => {
  ids = await addFlowLoopsModel(request)
})
test.afterAll(async ({ request }) => {
  await removeFlowLoopsModel(request, ids)
})
test.beforeEach(async ({ page }) => {
  await openProject(page, exampleProjectFile('diagrams'))
})

async function boxes(page: Page): Promise<Record<string, Box>> {
  const out: Record<string, Box> = {}
  for (const s of STEPS) out[s] = await boxOf(page.locator(nodeSel(s)))
  return out
}

const centre = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

/** Along the flow, then across it, for the direction. */
function checkFlow(b: Record<string, Box>, edges: { from: string; to: string }[], dir: 'TD' | 'LR') {
  const along = (n: string) => (dir === 'TD' ? centre(b[n]).y : centre(b[n]).x)
  const loopSet = new Set(LOOPS.map(([f, t]) => `${f}>${t}`))
  for (const e of edges) {
    if (loopSet.has(`${e.from}>${e.to}`)) continue
    expect(along(e.to), `${e.from} -> ${e.to}`).toBeGreaterThan(along(e.from))
  }
  for (const n of STEPS) {
    expect(along('start')).toBeLessThanOrEqual(along(n))
    expect(along('done')).toBeGreaterThanOrEqual(along(n))
  }
}

/** Each loop's path reaches past every node in the band it spans, on the loop side. */
async function checkCorridors(
  page: Page,
  b: Record<string, Box>,
  edges: { id: string; from: string; to: string }[],
  dir: 'TD' | 'LR',
): Promise<number[]> {
  const reach: number[] = []
  for (const [from, to] of LOOPS) {
    const edge = edges.find((e) => e.from === from && e.to === to)!
    const p = await boxOf(edgePath(page, edge.id))
    const lo = dir === 'TD' ? Math.min(b[from].y, b[to].y) : Math.min(b[from].x, b[to].x)
    const hi =
      dir === 'TD'
        ? Math.max(b[from].y + b[from].height, b[to].y + b[to].height)
        : Math.max(b[from].x + b[from].width, b[to].x + b[to].width)
    for (const n of STEPS) {
      const s = dir === 'TD' ? [b[n].y, b[n].y + b[n].height] : [b[n].x, b[n].x + b[n].width]
      if (s[1] <= lo || s[0] >= hi) continue
      if (dir === 'TD') expect(p.x + p.width, `${from} loop passes ${n}`).toBeGreaterThanOrEqual(b[n].x + b[n].width)
      else expect(p.y + p.height, `${from} loop passes ${n}`).toBeGreaterThanOrEqual(b[n].y + b[n].height)
    }
    const report = await pathReport(page.locator('body'), edge.id, [
      `${FLOW_LOOPS_ROOT}::${from}`,
      `${FLOW_LOOPS_ROOT}::${to}`,
    ])
    expect(report.crossed, `${from} -> ${to} runs through a node`).toEqual([])
    reach.push(dir === 'TD' ? p.x + p.width : p.y + p.height)
  }
  return reach
}

test('a view without its own layout opens as a flow, loops in corridors below (LR)', async ({ page }) => {
  await openView(page, FLOW_LOOPS_VIEW)
  await fitView(page)
  const edges = await successions(page, ids.projectId)
  const b = await boxes(page)
  checkFlow(b, edges, 'LR')
  const reach = await checkCorridors(page, b, edges, 'LR')
  expect(Math.abs(reach[0] - reach[1])).toBeGreaterThan(1)
})

for (const dir of ['TD', 'LR'] as const) {
  test(`Redraw: ${dir} lays the loops out and keeps the layout`, async ({ page }) => {
    await openView(page, FLOW_LOOPS_VIEW)
    await fitView(page)
    await page.getByRole('button', { name: `Redraw: ${dir}`, exact: true }).click()
    await page.waitForTimeout(800)
    await fitView(page)
    const edges = await successions(page, ids.projectId)
    const b = await boxes(page)
    checkFlow(b, edges, dir)
    const reach = await checkCorridors(page, b, edges, dir)
    expect(Math.abs(reach[0] - reach[1])).toBeGreaterThan(1)

    // The order along the flow survives a reopen.
    await openView(page, FLOW_LOOPS_VIEW)
    await fitView(page)
    checkFlow(await boxes(page), edges, dir)
  })
}

test('a drag in a view without its own layout saves the whole layout', async ({ page }) => {
  await openView(page, FLOW_LOOPS_DRAG_VIEW)
  await fitView(page)
  const before = await boxes(page)
  const ready = await boxOf(page.locator(nodeSel('ready')))
  const from = { x: ready.x + ready.width / 2, y: ready.y + ready.height / 2 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 40, from.y + 30, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(1200)

  await openView(page, FLOW_LOOPS_DRAG_VIEW)
  await fitView(page)
  const after = await boxes(page)
  // Seen from start, every node but the dragged one is where it was: nothing fell back
  // to the project default row.
  for (const n of STEPS) {
    if (n === 'ready') continue
    expect(after[n].x - after.start.x, `${n} x`).toBeCloseTo(before[n].x - before.start.x, -1)
    expect(after[n].y - after.start.y, `${n} y`).toBeCloseTo(before[n].y - before.start.y, -1)
  }
  expect(new Set(STEPS.map((n) => Math.round(after[n].y / 10))).size).toBeGreaterThan(1)
})

const UC = 'UseCases::Managing::Charge'

test('the Charge dialog returns its loop to the right of its nodes, through none of them', async ({ page }) => {
  await openProject(page, exampleProjectFile('electric_car'))
  await openView(page, 'UseCases::VehicleUseCaseView')
  await fitView(page)
  await page.locator(`.react-flow__node[data-id="${UC}"]`).dblclick()
  const dlg = page.getByRole('dialog', { name: 'Use case UC021 Charge' })
  await expect(dlg.locator('.react-flow__edge')).toHaveCount(8)
  const loopId = `${UC}::if_pluggedIn_yes`
  const loop = await boxOf(dlg.locator(`.react-flow__edge[data-id="${loopId}"] path.react-flow__edge-path`).first())
  const head = await boxOf(dlg.locator(`.react-flow__node[data-id="${UC}::transferEnergy"]`))
  const tail = await boxOf(dlg.locator(`.react-flow__node[data-id="${UC}::pluggedIn"]`))
  for (const name of ['transferEnergy', 'reportCharge', 'pluggedIn']) {
    const n = await boxOf(dlg.locator(`.react-flow__node[data-id="${UC}::${name}"]`))
    expect(n.y + n.height).toBeGreaterThan(head.y - 1)
    expect(n.y).toBeLessThan(tail.y + tail.height + 1)
    expect(loop.x + loop.width, name).toBeGreaterThanOrEqual(n.x + n.width + 12)
  }
  const report = await pathReport(dlg, loopId, [`${UC}::pluggedIn`, `${UC}::transferEnergy`])
  expect(report.crossed).toEqual([])
})

test('ChargeRealizationView: the loop ends at the right side of transferEnergy and crosses no node', async ({ page }) => {
  await openProject(page, exampleProjectFile('electric_car'))
  await openView(page, 'FunctionTraceability::ChargeRealizationView')
  await fitView(page)
  const loops = page.locator('.react-flow__edge[data-id$="if_pluggedIn_yes"]')
  expect(await loops.count()).toBeGreaterThan(0)
  const id = (await loops.first().getAttribute('data-id'))!
  const target = page.locator('.react-flow__node[data-id$="::transferEnergy"]').first()
  const tb = await boxOf(target)
  const report = await pathReport(page.locator('body'), id, [
    (await target.getAttribute('data-id'))!,
    (await page.locator('.react-flow__node[data-id$="::pluggedIn"]').first().getAttribute('data-id'))!,
  ])
  expect(report.crossed).toEqual([])
  expect(Math.abs(report.end.x - (tb.x + tb.width))).toBeLessThanOrEqual(2)
  expect(Math.abs(report.end.y - (tb.y + tb.height / 2))).toBeLessThanOrEqual(2)
})

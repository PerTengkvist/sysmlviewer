import { expect, test, type Page } from '@playwright/test'
import { exampleProjectFile, fitView, openProject, openView } from './helpers/diagram'
import { boxOf, edgePath, type Box } from './helpers/flowLoopsModel'
import {
  addFlowRedrawModel,
  nodeSel,
  pathEnds,
  removeFlowRedrawModel,
  successionOf,
  viewId,
} from './helpers/flowRedrawModel'

/**
 * Redraw: Connections in an action flow: the steps stay where they are, each
 * line leaves and enters on the sides facing its ends, loops return beside
 * the flow. The sides are saved per view, can be undone, and Redraw: TD / LR
 * forget them.
 */

let ids: { projectId: string; fileId: string }

test.beforeAll(async ({ request }) => {
  ids = await addFlowRedrawModel(request)
})
test.afterAll(async ({ request }) => {
  await removeFlowRedrawModel(request, ids)
})
test.beforeEach(async ({ page }) => {
  await openProject(page, exampleProjectFile('diagrams'))
})

const STEPS = ['start', 'load', 'test', 'ok', 'ready', 'report', 'wait', 'retry', 'giveUp', 'more', 'done']
const redraw = async (page: Page, name: string) => {
  await page.getByRole('button', { name, exact: true }).click()
  await page.waitForTimeout(900)
}

async function boxes(page: Page): Promise<Record<string, Box>> {
  const out: Record<string, Box> = {}
  for (const s of STEPS) out[s] = await boxOf(page.locator(nodeSel(s)))
  return out
}

/** Drags a step so that its centre is at the given offset from where it is. */
async function dragBy(page: Page, name: string, dx: number, dy: number): Promise<void> {
  const b = await boxOf(page.locator(nodeSel(name)))
  const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 6 })
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(900)
}

const tol = 3

test('Redraw: Connections leaves the steps, draws the lines on facing sides, undoes, and survives a reopen', async ({ page }) => {
  await openView(page, viewId('RedrawView'))
  await fitView(page)
  await redraw(page, 'Redraw: TD')
  await fitView(page)
  const { id } = await successionOf(page, ids.projectId, 'RedrawView', 'ok', 'ready')
  // TD: the yes branch leaves the decision on its left tip.
  const before = await boxes(page)
  const ok = before.ok
  const tipLeft = { x: ok.x, y: ok.y + ok.height / 2 }
  const first = await pathEnds(page, id)
  expect(Math.abs(first.start.x - tipLeft.x)).toBeLessThanOrEqual(tol)
  expect(Math.abs(first.start.y - tipLeft.y)).toBeLessThanOrEqual(tol)

  // Put ready beside ok, to its right, on the same height.
  const ready = before.ready
  await dragBy(
    page,
    'ready',
    ok.x + ok.width + 140 + ready.width / 2 - (ready.x + ready.width / 2),
    ok.y + ok.height / 2 - (ready.y + ready.height / 2),
  )
  const dragged = await boxes(page)

  await page.getByRole('button', { name: 'Redraw: Connections', exact: true }).click()
  await page.waitForTimeout(900)
  const after = await boxes(page)
  for (const s of STEPS) {
    for (const k of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(after[s][k] - dragged[s][k]), `${s}.${k} moved`).toBeLessThanOrEqual(1)
    }
  }
  const redrawn = await pathEnds(page, id)
  expect(Math.abs(redrawn.start.x - (after.ok.x + after.ok.width))).toBeLessThanOrEqual(tol)
  expect(Math.abs(redrawn.start.y - (after.ok.y + after.ok.height / 2))).toBeLessThanOrEqual(tol)
  expect(Math.abs(redrawn.end.x - after.ready.x)).toBeLessThanOrEqual(tol)
  expect(Math.abs(redrawn.end.y - (after.ready.y + after.ready.height / 2))).toBeLessThanOrEqual(tol)

  // Saved with the view, and still there after a reopen.
  expect((await successionOf(page, ids.projectId, 'RedrawView', 'ok', 'ready')).saved).toMatchObject({
    sourceSide: 'right',
    targetSide: 'left',
  })
  // Undo: the line has its old handles again and the view no longer saves the sides.
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.waitForTimeout(900)
  const undone = await pathEnds(page, id)
  const nowOk = await boxOf(page.locator(nodeSel('ok')))
  expect(Math.abs(undone.start.x - nowOk.x)).toBeLessThanOrEqual(tol)
  const saved = (await successionOf(page, ids.projectId, 'RedrawView', 'ok', 'ready')).saved
  expect(saved?.sourceSide ?? null).toBeNull()
  expect(saved?.targetSide ?? null).toBeNull()
  // The step is still where it was dragged to: undo of a line change moves nothing.
  const afterUndo = await boxOf(page.locator(nodeSel('ready')))
  expect(Math.abs(afterUndo.x - after.ready.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(afterUndo.y - after.ready.y)).toBeLessThanOrEqual(1)

  // Drawn again, the sides survive a reopen (the undo history does not).
  await page.getByRole('button', { name: 'Redraw: Connections', exact: true }).click()
  await page.waitForTimeout(900)
  await openView(page, viewId('RedrawView'))
  await fitView(page)
  const reopenBoxes = await boxes(page)
  const reopened = await pathEnds(page, id)
  expect(Math.abs(reopened.start.x - (reopenBoxes.ok.x + reopenBoxes.ok.width))).toBeLessThanOrEqual(tol)
  expect(Math.abs(reopened.end.x - reopenBoxes.ready.x)).toBeLessThanOrEqual(tol)

})

test('a loop dragged into its corridor is routed round the step by Redraw: Connections', async ({ page }) => {
  await openView(page, viewId('CorridorView'))
  await fitView(page)
  await redraw(page, 'Redraw: LR')
  await fitView(page)
  const { id } = await successionOf(page, ids.projectId, 'CorridorView', 'retry', 'load')
  const corridor = await boxOf(edgePath(page, id))
  const wait = await boxOf(page.locator(nodeSel('wait')))
  // LR: the loop returns below the flow. Put wait down into its corridor.
  await dragBy(page, 'wait', 0, corridor.y + corridor.height + 30 - (wait.y + wait.height))
  const moved = await boxOf(page.locator(nodeSel('wait')))
  const stale = await boxOf(edgePath(page, id))
  expect(stale.y + stale.height).toBeLessThan(moved.y + moved.height)

  await page.getByRole('button', { name: 'Redraw: Connections', exact: true }).click()
  await page.waitForTimeout(900)
  const routed = await boxOf(edgePath(page, id))
  const waitNow = await boxOf(page.locator(nodeSel('wait')))
  expect(Math.abs(waitNow.y - moved.y)).toBeLessThanOrEqual(1)
  expect(routed.y + routed.height).toBeGreaterThanOrEqual(waitNow.y + waitNow.height + 12)
  expect((await successionOf(page, ids.projectId, 'CorridorView', 'retry', 'load')).saved).toMatchObject({
    sourceSide: 'bottom',
    targetSide: 'bottom',
  })
})

test('Redraw: TD brings the canonical handles back and forgets the saved sides', async ({ page }) => {
  await openView(page, viewId('RedrawView'))
  await fitView(page)
  await redraw(page, 'Redraw: TD')
  await fitView(page)
  const { id } = await successionOf(page, ids.projectId, 'RedrawView', 'ok', 'ready')
  const b = await boxes(page)
  await dragBy(page, 'ready', b.ok.x + b.ok.width + 140 - b.ready.x, b.ok.y - b.ready.y)
  await page.getByRole('button', { name: 'Redraw: Connections', exact: true }).click()
  await page.waitForTimeout(900)
  expect((await successionOf(page, ids.projectId, 'RedrawView', 'ok', 'ready')).saved?.sourceSide).toBe('right')

  await redraw(page, 'Redraw: TD')
  await fitView(page)
  const { saved } = await successionOf(page, ids.projectId, 'RedrawView', 'ok', 'ready')
  expect(saved?.sourceSide ?? null).toBeNull()
  expect(saved?.targetSide ?? null).toBeNull()
  const now = await boxes(page)
  const ends = await pathEnds(page, id)
  // Top-down again: the yes branch leaves on the left tip and enters ready from above.
  expect(Math.abs(ends.start.x - now.ok.x)).toBeLessThanOrEqual(tol)
  expect(Math.abs(ends.end.y - now.ready.y)).toBeLessThanOrEqual(tol)
})

test('in a view without a layout of its own the sides are saved with the positions they were drawn on', async ({ page }) => {
  await openView(page, viewId('FreshView'))
  await fitView(page)
  const before = await boxes(page)
  const url = `/api/projects/${ids.projectId}/views/${encodeURIComponent(viewId('FreshView'))}`
  expect(((await (await page.request.get(url)).json()) as { hasViewLayout?: boolean }).hasViewLayout).toBeFalsy()

  await page.getByRole('button', { name: 'Redraw: Connections', exact: true }).click()
  await page.waitForTimeout(900)
  const payload = (await (await page.request.get(url)).json()) as {
    hasViewLayout?: boolean
    visualization: { nodes: Record<string, { x: number; y: number }> }
  }
  expect(payload.hasViewLayout).toBe(true)
  const start = payload.visualization.nodes[`${'FlowRedraw::Retry'}::start`]
  expect(start).toBeTruthy()
  // The saved layout is the one that was on screen.
  await openView(page, viewId('FreshView'))
  await fitView(page)
  const after = await boxes(page)
  for (const s of STEPS) {
    expect(Math.abs(after[s].x - after.start.x - (before[s].x - before.start.x)), `${s} x`).toBeLessThanOrEqual(2)
    expect(Math.abs(after[s].y - after.start.y - (before[s].y - before.start.y)), `${s} y`).toBeLessThanOrEqual(2)
  }
})

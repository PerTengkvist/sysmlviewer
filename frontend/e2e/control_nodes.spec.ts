import { expect, test, type Locator, type Page } from '@playwright/test'
import { exampleProjectFile, fitView, openProject, openView } from './helpers/diagram'

/**
 * Control nodes in activity flows (examples/diagrams/control_nodes.sysml): fork and join are
 * bars across the flow, merge and decide are diamonds, guarded branches carry [g] and [else].
 */

const WASH = 'ControlNodes::Wash'
const CAR = 'ControlNodes::WashCar'
const nodeSel = (root: string, name: string) => `.react-flow__node[data-id="${root}::${name}"]`

type Box = { x: number; y: number; width: number; height: number }
async function boxOf(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox()
  expect(b).toBeTruthy()
  return b!
}

/** The drawn box of the bar or diamond inside a node (the node box is its bounding box too). */
const shapeBox = (root: Locator, name: string, base: string, shape: string) =>
  boxOf(root.locator(nodeSel(base, name)).locator(shape))

let projectId = ''
test.beforeEach(async ({ page }) => {
  projectId = await openProject(page, exampleProjectFile('diagrams'))
})

const redraw = async (page: Page, name: string) => {
  await page.getByRole('button', { name, exact: true }).click()
  await page.waitForTimeout(900)
  await fitView(page)
}

test('WashFlowView draws fork and join as bars, merge and decide as diamonds, and labels the guards', async ({ page }) => {
  await openView(page, 'ControlNodes::WashFlowView')
  await fitView(page)
  const root = page.locator('.react-flow')
  const start = await boxOf(root.locator(nodeSel(WASH, 'start')))
  const done = await boxOf(root.locator(nodeSel(WASH, 'done')))
  const runsDown = Math.abs(done.y - start.y) > Math.abs(done.x - start.x)

  for (const name of ['fork1', 'rinsed']) {
    const bar = await shapeBox(root, name, WASH, '.action-bar')
    const long = Math.max(bar.width, bar.height)
    const short = Math.min(bar.width, bar.height)
    expect(long, `${name} is a bar`).toBeGreaterThanOrEqual(4 * short)
    // The long axis lies across the flow.
    if (runsDown) expect(bar.width, name).toBe(long)
    else expect(bar.height, name).toBe(long)
  }
  for (const name of ['again', 'clean']) {
    await expect(root.locator(nodeSel(WASH, name)).locator('.action-decision-diamond')).toHaveCount(1)
  }
  // Decide has its name, merge and the anonymous fork have none.
  await expect(root.locator(nodeSel(WASH, 'clean'))).toContainText('Clean?')
  const texts = await root.locator('.react-flow__node-action').allInnerTexts()
  for (const t of texts) expect(t.trim()).not.toMatch(/^(fork|join|merge|decide)\d*$/i)
  await expect(root.locator(nodeSel(WASH, 'again')).locator('.action-decision-label')).toHaveCount(0)

  await expect(root.locator('.react-flow__edge-text', { hasText: '[spotless]' })).toHaveCount(1)
  await expect(root.locator('.react-flow__edge-text', { hasText: '[else]' })).toHaveCount(1)
})

test('Redraw: TD lays the bars across the flow, the branches in a row and the loop in the corridor', async ({ page }) => {
  await openView(page, 'ControlNodes::WashFlowView')
  await redraw(page, 'Redraw: TD')
  const root = page.locator('.react-flow')
  for (const name of ['fork1', 'rinsed']) {
    const bar = await shapeBox(root, name, WASH, '.action-bar')
    expect(bar.width, `${name} lies across`).toBeGreaterThanOrEqual(4 * bar.height)
  }
  const spray = await boxOf(root.locator(nodeSel(WASH, 'spray')))
  const sweep = await boxOf(root.locator(nodeSel(WASH, 'sweep')))
  expect(Math.abs(spray.y - sweep.y)).toBeLessThanOrEqual(1)
  expect(spray.x).not.toBe(sweep.x)
  const fork = await shapeBox(root, 'fork1', WASH, '.action-bar')
  const mids = [spray, sweep].map((b) => b.x + b.width / 2)
  expect(fork.x).toBeLessThanOrEqual(Math.min(...mids))
  expect(fork.x + fork.width).toBeGreaterThanOrEqual(Math.max(...mids))

  // The loop `else again` returns beside the flow: again is above clean, and the [else] edge
  // runs right of the nodes in its band to the right tip of the merge.
  const again = await boxOf(root.locator(nodeSel(WASH, 'again')))
  const clean = await boxOf(root.locator(nodeSel(WASH, 'clean')))
  expect(again.y + again.height).toBeLessThan(clean.y)
  const res = await page.request.get(`/api/projects/${projectId}/views/${encodeURIComponent('ControlNodes::WashFlowView')}`)
  const semantic = ((await res.json()) as {
    semantic: Record<string, { id: string; kind: string; isElse?: boolean; sourceId?: string; targetId?: string }>
  }).semantic
  const edgeId = Object.values(semantic).find(
    (e) => e.kind === 'succession' && e.isElse && e.targetId === `${WASH}::again`,
  )!.id
  const path = await root.evaluate((el, id) => {
    const p = el.querySelector<SVGPathElement>(`.react-flow__edge[data-id="${id}"] path.react-flow__edge-path`)!
    const ctm = p.getScreenCTM()!
    const pts: { x: number; y: number }[] = []
    for (let d = 0; d <= p.getTotalLength(); d += 2) {
      const q = p.getPointAtLength(d)
      const t = new DOMPoint(q.x, q.y).matrixTransform(ctm)
      pts.push({ x: t.x, y: t.y })
    }
    return pts
  }, edgeId)
  // Right of every node in the band of the loop: again, inspect and clean.
  const band = await Promise.all(['again', 'inspect', 'clean'].map((n) => boxOf(root.locator(nodeSel(WASH, n)))))
  const rightMost = Math.max(...band.map((b) => b.x + b.width))
  expect(Math.max(...path.map((p) => p.x))).toBeGreaterThan(rightMost)
  const end = path[path.length - 1]
  expect(Math.abs(end.x - (again.x + again.width))).toBeLessThanOrEqual(3)
  expect(Math.abs(end.y - (again.y + again.height / 2))).toBeLessThanOrEqual(3)
})

test('a view laid out top-down reopens top-down, with its bars across the flow', async ({ page }) => {
  await openView(page, 'ControlNodes::WashFlowView')
  await redraw(page, 'Redraw: TD')
  await openView(page, 'ControlNodes::WashFlowView')
  await fitView(page)
  const root = page.locator('.react-flow')
  for (const name of ['fork1', 'rinsed']) {
    const bar = await shapeBox(root, name, WASH, '.action-bar')
    expect(bar.width, `${name} still lies across`).toBeGreaterThanOrEqual(4 * bar.height)
  }
})

test('Redraw: Connections leaves and enters the bars on their long sides', async ({ page }) => {
  await openView(page, 'ControlNodes::WashFlowView')
  await redraw(page, 'Redraw: TD')
  await page.getByRole('button', { name: 'Redraw: Connections', exact: true }).click()
  await page.waitForTimeout(900)
  const root = page.locator('.react-flow')
  const res = await page.request.get(`/api/projects/${projectId}/views/${encodeURIComponent('ControlNodes::WashFlowView')}`)
  const sem = ((await res.json()) as {
    semantic: Record<string, { id: string; kind: string; sourceId?: string; targetId?: string }>
  }).semantic
  const edge = (from: string, to: string) =>
    Object.values(sem).find((e) => e.kind === 'succession' && e.sourceId === `${WASH}::${from}` && e.targetId === `${WASH}::${to}`)!.id
  const ends = (id: string) =>
    page.evaluate((edgeId) => {
      const p = document.querySelector<SVGPathElement>(`.react-flow__edge[data-id="${edgeId}"] path.react-flow__edge-path`)!
      const ctm = p.getScreenCTM()!
      const at = (d: number) => {
        const q = p.getPointAtLength(d)
        const t = new DOMPoint(q.x, q.y).matrixTransform(ctm)
        return { x: t.x, y: t.y }
      }
      return { start: at(0), end: at(p.getTotalLength()) }
    }, id)
  const fork = await shapeBox(root, 'fork1', WASH, '.action-bar')
  const join = await shapeBox(root, 'rinsed', WASH, '.action-bar')
  // The fork's lines leave its bottom side, the join's lines enter its top side.
  expect(Math.abs((await ends(edge('fork1', 'spray'))).start.y - (fork.y + fork.height))).toBeLessThanOrEqual(3)
  expect(Math.abs((await ends(edge('fork1', 'sweep'))).start.y - (fork.y + fork.height))).toBeLessThanOrEqual(3)
  expect(Math.abs((await ends(edge('spray', 'rinsed'))).end.y - join.y)).toBeLessThanOrEqual(3)
  expect(Math.abs((await ends(edge('sweep', 'rinsed'))).end.y - join.y)).toBeLessThanOrEqual(3)
})

test('the WashCar dialog draws the same shapes, with the branches side by side and the join under both', async ({ page }) => {
  await openView(page, 'ControlNodes::WashUseCaseView')
  await fitView(page)
  await page.locator(nodeSel('ControlNodes', 'WashCar')).dblclick()
  const dlg = page.getByRole('dialog', { name: /Use case .*WashCar/ })
  await expect(dlg.locator('.react-flow__edge')).toHaveCount(10)
  for (const name of ['fork1', 'rinsed']) {
    const bar = await shapeBox(dlg, name, CAR, '.action-bar')
    expect(bar.width, `${name} lies across`).toBeGreaterThanOrEqual(4 * bar.height)
  }
  for (const name of ['retry', 'clean']) {
    await expect(dlg.locator(nodeSel(CAR, name)).locator('.action-decision-diamond')).toHaveCount(1)
  }
  const spray = await boxOf(dlg.locator(nodeSel(CAR, 'spray')))
  const sweep = await boxOf(dlg.locator(nodeSel(CAR, 'sweep')))
  const join = await boxOf(dlg.locator(nodeSel(CAR, 'rinsed')))
  expect(Math.abs(spray.y - sweep.y)).toBeLessThanOrEqual(1)
  expect(Math.abs(spray.x - sweep.x)).toBeGreaterThan(20)
  expect(join.y).toBeGreaterThan(Math.max(spray.y + spray.height, sweep.y + sweep.height) - 1)
  await expect(dlg.locator('.react-flow__edge-text', { hasText: '[spotless]' })).toHaveCount(1)
  await expect(dlg.locator('.react-flow__edge-text', { hasText: '[else]' })).toHaveCount(1)
})

import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { exampleProjectFile } from './diagram'

/** The flow of flowLoopsModel in a package of its own, so both specs can add their model. */
export const FLOW_REDRAW_FILE = 'flow_redraw_e2e.sysml'
export const FLOW_REDRAW_ROOT = 'FlowRedraw::Retry'
export const FLOW_REDRAW_VIEWS = ['RedrawView', 'CorridorView', 'FreshView']
export const viewId = (name: string) => `FlowRedraw::${name}`

export const FLOW_REDRAW_MODEL = `package FlowRedraw {
  action def Retry {
    action load; action test; action ready; action report; action wait; action giveUp;
    first start;
    then load;
    then test;
    then if ok then ready else report;
    first report then wait;
    then if retry then load else giveUp;
    first ready;
    then if more then test else done;
    first giveUp then done;
  }
  view RedrawView : ActionFlowView { expose Retry; }
  view CorridorView : ActionFlowView { expose Retry; }
  view FreshView : ActionFlowView { expose Retry; }
}
`

export const nodeSel = (name: string) => `.react-flow__node[data-id="${FLOW_REDRAW_ROOT}::${name}"]`

export async function addFlowRedrawModel(
  request: APIRequestContext,
): Promise<{ projectId: string; fileId: string }> {
  const projectFile = exampleProjectFile('diagrams')
  writeFileSync(path.join(path.dirname(projectFile), FLOW_REDRAW_FILE), FLOW_REDRAW_MODEL)
  const res = await request.post('/api/session/open', { data: { projectFile } })
  const projectId = ((await res.json()) as { project: { id: string } }).project.id
  const added = await request.post(`/api/projects/${projectId}/files`, {
    data: { path: FLOW_REDRAW_FILE },
  })
  expect(added.ok(), await added.text()).toBeTruthy()
  const project = (await added.json()) as { files: { id: string; path: string }[] }
  const fileId = project.files.find((f) => f.path.endsWith(FLOW_REDRAW_FILE))!.id
  return { projectId, fileId }
}

export async function removeFlowRedrawModel(
  request: APIRequestContext,
  ids: { projectId: string; fileId: string },
): Promise<void> {
  await request.delete(`/api/projects/${ids.projectId}/files/item/${ids.fileId}`)
  const dir = path.dirname(exampleProjectFile('diagrams'))
  rmSync(path.join(dir, FLOW_REDRAW_FILE), { force: true })
  for (const view of FLOW_REDRAW_VIEWS) rmSync(path.join(dir, 'views', `${view}.json`), { force: true })
}

export type SavedSides = { sourceSide?: string | null; targetSide?: string | null } | undefined

/** Id of the succession from step `from` to step `to`, and what the view saved for it. */
export async function successionOf(
  page: Page,
  projectId: string,
  view: string,
  from: string,
  to: string,
): Promise<{ id: string; saved: SavedSides }> {
  const res = await page.request.get(`/api/projects/${projectId}/views/${encodeURIComponent(viewId(view))}`)
  const payload = (await res.json()) as {
    semantic: Record<string, { id: string; kind: string; sourceId?: string; targetId?: string }>
    visualization: { edges: Record<string, { sourceSide?: string | null; targetSide?: string | null }> }
  }
  const found = Object.values(payload.semantic).find(
    (e) => e.kind === 'succession' && e.sourceId === `${FLOW_REDRAW_ROOT}::${from}` && e.targetId === `${FLOW_REDRAW_ROOT}::${to}`,
  )
  expect(found, `${from} -> ${to}`).toBeTruthy()
  return { id: found!.id, saved: payload.visualization.edges[found!.id] }
}

/** Where a drawn edge starts and ends, in client coordinates. */
export async function pathEnds(
  page: Page,
  edgeId: string,
): Promise<{ start: { x: number; y: number }; end: { x: number; y: number } }> {
  return page.evaluate((id) => {
    const path = document.querySelector<SVGPathElement>(
      `.react-flow__edge[data-id="${id}"] path.react-flow__edge-path`,
    )!
    const ctm = path.getScreenCTM()!
    const at = (d: number) => {
      const p = path.getPointAtLength(d)
      const q = new DOMPoint(p.x, p.y).matrixTransform(ctm)
      return { x: q.x, y: q.y }
    }
    return { start: at(0), end: at(path.getTotalLength()) }
  }, edgeId)
}

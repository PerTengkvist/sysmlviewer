import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { exampleProjectFile } from './diagram'

/** A flow with two overlapping loops (retry -> load, more -> test). */
export const FLOW_LOOPS_FILE = 'flow_loops_e2e.sysml'
export const FLOW_LOOPS_VIEW = 'FlowLoops::RetryFlowView'
export const FLOW_LOOPS_ROOT = 'FlowLoops::Retry'

export const FLOW_LOOPS_MODEL = `package FlowLoops {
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
  view RetryFlowView : ActionFlowView { expose Retry; }
}
`

export const nodeSel = (name: string) => `.react-flow__node[data-id="${FLOW_LOOPS_ROOT}::${name}"]`

/** Adds the model to the temp copy of the diagrams example; returns what cleanup needs. */
export async function addFlowLoopsModel(
  request: APIRequestContext,
): Promise<{ projectId: string; fileId: string }> {
  const projectFile = exampleProjectFile('diagrams')
  writeFileSync(path.join(path.dirname(projectFile), FLOW_LOOPS_FILE), FLOW_LOOPS_MODEL)
  const res = await request.post('/api/session/open', { data: { projectFile } })
  const projectId = ((await res.json()) as { project: { id: string } }).project.id
  const added = await request.post(`/api/projects/${projectId}/files`, {
    data: { path: FLOW_LOOPS_FILE },
  })
  expect(added.ok(), await added.text()).toBeTruthy()
  const project = (await added.json()) as { files: { id: string; path: string }[] }
  const fileId = project.files.find((f) => f.path.endsWith(FLOW_LOOPS_FILE))!.id
  return { projectId, fileId }
}

export async function removeFlowLoopsModel(
  request: APIRequestContext,
  ids: { projectId: string; fileId: string },
): Promise<void> {
  await request.delete(`/api/projects/${ids.projectId}/files/item/${ids.fileId}`)
  rmSync(path.join(path.dirname(exampleProjectFile('diagrams')), FLOW_LOOPS_FILE), { force: true })
}

export type Box = { x: number; y: number; width: number; height: number }

export async function boxOf(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox()
  expect(b).toBeTruthy()
  return b!
}

/** The successions of the flow as [id, source name, target name]. */
export async function successions(
  page: Page,
  projectId: string,
): Promise<{ id: string; from: string; to: string }[]> {
  const res = await page.request.get(
    `/api/projects/${projectId}/views/${encodeURIComponent(FLOW_LOOPS_VIEW)}`,
  )
  const view = (await res.json()) as {
    semantic: Record<string, { id: string; kind: string; sourceId?: string; targetId?: string }>
  }
  const name = (id?: string) => (id ?? '').split('::').pop()!
  return Object.values(view.semantic)
    .filter((e) => e.kind === 'succession' && e.id.startsWith(`${FLOW_LOOPS_ROOT}::`))
    .map((e) => ({ id: e.id, from: name(e.sourceId), to: name(e.targetId) }))
}

export const edgePath = (page: Page, id: string) =>
  page.locator(`.react-flow__edge[data-id="${id}"] path.react-flow__edge-path`).first()

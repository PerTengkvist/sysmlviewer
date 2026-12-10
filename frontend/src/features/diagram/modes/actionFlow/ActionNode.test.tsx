import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ReactFlowProvider, type NodeProps } from '@xyflow/react'
import { ActionNode, type ActionNodeData } from './ActionNode'

function render(data: Partial<ActionNodeData>): string {
  const props = {
    id: 'n1',
    data: { label: 'n1', artifactId: 'n1', viewMode: 'light', ...data },
    selected: false,
  } as unknown as NodeProps
  return renderToStaticMarkup(
    createElement(ReactFlowProvider, null, createElement(ActionNode, props)),
  )
}

/** Handle ids in DOM order with their type and side. */
function handles(html: string): string[] {
  return [...html.matchAll(/<div[^>]*data-handleid="([^"]+)"[^>]*>/g)].map((m) => {
    const tag = m[0]
    const type = tag.includes(' source') ? 'source' : 'target'
    const side = /react-flow__handle-(left|right|top|bottom)/.exec(tag)?.[1]
    return `${m[1]}:${type}:${side}`
  })
}

describe('ActionNode handles', () => {
  it('an action has a right-side input for a loop back, after its other handles', () => {
    expect(handles(render({}))).toEqual([
      'out:source:right',
      'in:target:left',
      'bottom:source:bottom',
      'top:target:top',
      'in-right:target:right',
      'in-bottom:target:bottom',
      'out-top:source:top',
      'out-left:source:left',
    ])
  })

  it('start can leave on every side, the new sides last', () => {
    expect(handles(render({ isStart: true }))).toEqual([
      'out:source:right',
      'bottom:source:bottom',
      'out-top:source:top',
      'out-left:source:left',
    ])
  })

  it('a decision has a right-side input after its other handles', () => {
    const ids = handles(render({ isDecision: true }))
    expect(ids.slice(0, 6)).toEqual([
      'in-top:target:top',
      'in-left:target:left',
      'out-bottom:source:bottom',
      'out-left:source:left',
      'out-right:source:right',
      'out-top:source:top',
    ])
    expect(ids).toHaveLength(8)
    expect(ids[6]).toBe('in-right:target:right')
    expect(ids[7]).toBe('in-bottom:target:bottom')
  })

  it('done has a right-side input after its other handles', () => {
    const ids = handles(render({ isDone: true }))
    expect(ids.slice(0, 4)).toEqual([
      'in:target:left',
      'top:target:top',
      'out:source:right',
      'bottom:source:bottom',
    ])
    expect(ids[4]).toBe('in-right:target:right')
    expect(ids[5]).toBe('in-bottom:target:bottom')
    expect(ids).toHaveLength(6)
  })
})

describe('ActionNode performer', () => {
  it('shows who performs the action under its name', () => {
    const html = render({ label: 'Check Credential', performedBy: ['authenticate'] })
    expect(html).toMatch(/<span class="action-performer"[^>]*>⟨authenticate⟩<\/span>/)
  })

  it('joins several performers', () => {
    const html = render({ label: 'Step', performedBy: ['a', 'b'] })
    expect(html).toContain('⟨a, b⟩')
  })

  it('has no performer row without performers', () => {
    expect(render({ label: 'Step' })).not.toContain('action-performer')
  })
})

describe('ActionNode decision shape', () => {
  it('draws the diamond across the whole node, its tips at the middle of each side', () => {
    const html = render({ isDecision: true, label: 'Ok?' })
    // Not a rotated square: its tips would miss the node box (and so the handles).
    expect(html).not.toContain('rotate(')
    expect(html).toMatch(/<polygon[^>]*points="50,0 100,50 50,100 0,50"/)
    expect(html).toMatch(/<svg[^>]*viewBox="0 0 100 100"[^>]*preserveAspectRatio="none"/)
  })

  it('leaves its handles where React Flow puts them: the middle of each side', () => {
    const html = render({ isDecision: true })
    const tags = [...html.matchAll(/<div[^>]*data-handleid="[^"]+"[^>]*>/g)].map((m) => m[0])
    expect(tags).toHaveLength(8)
    for (const tag of tags) expect(tag).not.toMatch(/style="[^"]*(top|left|right|bottom|transform)/)
  })
})

describe('ActionNode connection handles', () => {
  it('marks the connection handles of every shape so they can be hidden until Option', () => {
    for (const data of [{}, { isDecision: true }, { isDone: true }]) {
      const tags = [...render(data).matchAll(/<div[^>]*data-handleid="[^"]+"[^>]*>/g)]
      expect(tags.length).toBeGreaterThan(0)
      for (const m of tags) expect(m[0]).toContain('flow-handle')
    }
  })
})

describe('ActionNode in a use case realization', () => {
  it('draws an unrealized step with a warning and a red frame class', () => {
    const html = render({ label: 'Ask For Brake', unrealized: true })
    expect(html).toContain('action-node unrealized')
    expect(html).toContain('⚠')
    expect(html).toContain('Ask For Brake')
  })

  it('draws a coarse step dashed, and a plain step with neither mark', () => {
    expect(render({ coarse: true })).toContain('action-node coarse')
    const plain = render({})
    expect(plain).not.toContain('unrealized')
    expect(plain).not.toContain('coarse')
    expect(plain).not.toContain('⚠')
    expect(plain).not.toContain('action-badge')
  })

  it('shows the +n badge, and a call node without the action stereotype', () => {
    expect(render({ badge: '+2' })).toContain('<span class="action-badge">+2</span>')
    const call = render({ isCall: true, label: '▸ Start' })
    expect(call).toContain('action-node call')
    expect(call).not.toContain('«action»')
    expect(call).toContain('▸ Start')
  })

  it('tells the lane it sits in', () => {
    expect(render({ laneId: 'lane-a' })).toContain('data-lane-id="lane-a"')
  })
})

describe('ActionNode control nodes', () => {
  const ACTION_ROW = [
    'out:source:right',
    'in:target:left',
    'bottom:source:bottom',
    'top:target:top',
    'in-right:target:right',
    'in-bottom:target:bottom',
    'out-top:source:top',
    'out-left:source:left',
  ]

  it('draws fork and join as a bar with the whole action handle row', () => {
    for (const controlKind of ['fork', 'join'] as const) {
      const html = render({ controlKind, label: '', flowDir: 'TD' })
      expect(html).toMatch(/<div class="action-bar"[^>]*data-flow="TD"/)
      expect(html).not.toContain('action-node')
      expect(handles(html)).toEqual(ACTION_ROW)
    }
  })

  it('draws a merge as the decision diamond with its eight handles and no label', () => {
    const html = render({ controlKind: 'merge', label: '' })
    expect(html).toContain('action-decision-diamond')
    expect(html).not.toContain('action-decision-label')
    expect(html).toContain('action-merge')
    expect(handles(html)).toEqual(handles(render({ isDecision: true })))
    expect(handles(html)).toHaveLength(8)
  })

  it('names the control node in the title of a bar and a merge', () => {
    expect(render({ controlKind: 'fork', label: 'Fork' })).toContain('title="Fork"')
    expect(render({ controlKind: 'merge', label: 'Again' })).toContain('title="Again"')
  })

  it('leaves the label of an anonymous decide out', () => {
    const html = render({ isDecision: true, controlKind: 'decide', label: '' })
    expect(html).toContain('action-decision-diamond')
    expect(html).not.toContain('action-decision-label')
    expect(render({ isDecision: true, label: 'Ok?' })).toContain('action-decision-label')
  })
})

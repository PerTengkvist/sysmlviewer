import { describe, expect, it } from 'vitest'
import type { ViewPayload } from '../../../../api'
import { expandRealizationFlow } from './expandRealizationFlow'
import { AUTH, BC, DRIVER, FLOW, IMMO, SEC, UC, VC, el, fixture, fstep, step, succ } from './realizationFixture.testutil'

const pairs = (f: ReturnType<typeof expandRealizationFlow>) =>
  f.edges.map((e) => [e.source, e.target].join('>')).sort()
const lane = (f: ReturnType<typeof expandRealizationFlow>, id: string) =>
  f.nodes.find((n) => n.id === id)?.lane

describe('blackbox', () => {
  it('keeps the use case flow and puts each step in its actor lane or in the system lane', () => {
    const f = expandRealizationFlow(fixture(), 'blackbox')
    expect(f.nodes.map((n) => n.id).sort()).toEqual(
      ['start', 'pressStart', 'checkKey', 'showReady', 'askForBrake', 'done'].map(step).sort(),
    )
    expect(pairs(f)).toEqual(
      [
        [step('start'), step('pressStart')],
        [step('pressStart'), step('checkKey')],
        [step('checkKey'), step('showReady')],
        [step('showReady'), step('done')],
      ]
        .map((p) => p.join('>'))
        .sort(),
    )
    expect(f.lanes.map((l) => l.id)).toEqual([DRIVER, 'system'])
    expect(lane(f, step('pressStart'))).toBe(DRIVER)
    for (const s of ['checkKey', 'showReady', 'askForBrake']) expect(lane(f, step(s))).toBe('system')
    // start leads into the first step's lane, done follows the last.
    expect(lane(f, step('start'))).toBe(DRIVER)
    expect(lane(f, step('done'))).toBe('system')
  })

  it('names the system lane after the subject, else "System"', () => {
    expect(expandRealizationFlow(fixture(), 'blackbox').lanes.at(-1)!.label).toBe('System')
    const subject = `${UC}::car`
    const f = expandRealizationFlow(
      fixture({ extra: [el(subject, 'part', { name: 'Car' })], realization: { subject } }),
      'blackbox',
    )
    expect(f.lanes.at(-1)).toMatchObject({ id: 'system', label: 'Car', kind: 'system' })
    expect(f.lanes[0]).toMatchObject({ id: DRIVER, label: 'Driver', kind: 'actor' })
  })

  it('marks an unrealized step also without the white box', () => {
    const f = expandRealizationFlow(fixture(), 'blackbox')
    expect(f.nodes.find((n) => n.id === step('askForBrake'))).toMatchObject({ unrealized: true })
    expect(f.nodes.find((n) => n.id === step('checkKey'))?.unrealized).toBeFalsy()
  })
})

describe('whitebox', () => {
  it('replaces each realized step by its function steps and keeps the order', () => {
    const f = expandRealizationFlow(fixture(), 'whitebox')
    const ids = f.nodes.map((n) => n.id)
    expect(ids).toContain(fstep('checkKeyInCabin'))
    expect(ids).toContain(fstep('releaseImmobilizer'))
    expect(ids).not.toContain(step('checkKey'))
    expect(ids).not.toContain(step('showReady'))
    expect(pairs(f)).toEqual(
      [
        [step('start'), step('pressStart')],
        [step('pressStart'), fstep('checkKeyInCabin')],
        [fstep('checkKeyInCabin'), fstep('releaseImmobilizer')],
        [fstep('releaseImmobilizer'), step('done')],
      ]
        .map((p) => p.join('>'))
        .sort(),
    )
    // Function steps stand for themselves when selected.
    expect(f.nodes.find((n) => n.id === fstep('checkKeyInCabin'))).toMatchObject({
      artifactId: fstep('checkKeyInCabin'),
      label: 'Check Key In Cabin',
    })
  })

  it('runs the use case decision into the first step of a chain', () => {
    const guard = step('ok')
    const f = expandRealizationFlow(
      fixture({
        extra: [el(guard, 'action', { typeRef: 'decide' })],
        successions: [
          succ(UC, 1, step('start'), step('pressStart')),
          succ(UC, 2, step('pressStart'), guard),
          succ(UC, 3, guard, step('checkKey'), 'if_ok_yes'),
          succ(UC, 4, guard, step('showReady'), 'if_ok_else'),
          succ(UC, 5, step('checkKey'), step('done')),
          succ(UC, 6, step('showReady'), step('done')),
        ],
      }),
      'whitebox',
    )
    const byPair = Object.fromEntries(f.edges.map((e) => [`${e.source}>${e.target}`, e.label]))
    expect(byPair[`${guard}>${fstep('checkKeyInCabin')}`]).toBe('YES')
    expect(byPair[`${guard}>${fstep('releaseImmobilizer')}`]).toBe('NO')
    expect(f.nodes.find((n) => n.id === guard)).toMatchObject({ kind: 'decision' })
    expect(lane(f, guard)).toBe(DRIVER) // a decision stays where the flow comes from
  })

  it('orders two realizing steps by rank in their function flow, not by link order', () => {
    const f = expandRealizationFlow(
      fixture({
        realization: {
          stepRealizers: { [step('checkKey')]: [fstep('releaseImmobilizer'), fstep('checkKeyInCabin')] },
          systemSteps: [step('checkKey')],
          unrealizedSteps: [],
          realizerNodes: { [fstep('checkKeyInCabin')]: [AUTH], [fstep('releaseImmobilizer')]: [IMMO] },
        },
        successions: [
          succ(UC, 1, step('start'), step('pressStart')),
          succ(UC, 2, step('pressStart'), step('checkKey')),
          succ(UC, 3, step('checkKey'), step('done')),
        ],
      }),
      'whitebox',
    )
    expect(pairs(f)).toEqual(
      [
        [step('start'), step('pressStart')],
        [step('pressStart'), fstep('checkKeyInCabin')],
        [fstep('checkKeyInCabin'), fstep('releaseImmobilizer')],
        [fstep('releaseImmobilizer'), step('done')],
      ]
        .map((p) => p.join('>'))
        .sort(),
    )
  })

  it('draws a function step that realizes two use case steps twice, as <ucStep>/<fStep>', () => {
    const f = expandRealizationFlow(
      fixture({
        realization: {
          stepRealizers: {
            [step('checkKey')]: [fstep('checkKeyInCabin')],
            [step('showReady')]: [fstep('checkKeyInCabin'), fstep('releaseImmobilizer')],
          },
          unrealizedSteps: [step('askForBrake')],
        },
      }),
      'whitebox',
    )
    const ids = f.nodes.map((n) => n.id)
    expect(ids).toContain(`${step('checkKey')}/${fstep('checkKeyInCabin')}`)
    expect(ids).toContain(`${step('showReady')}/${fstep('checkKeyInCabin')}`)
    expect(ids).not.toContain(fstep('checkKeyInCabin'))
    // A step that realizes one step keeps its own id.
    expect(ids).toContain(fstep('releaseImmobilizer'))
    expect(f.nodes.find((n) => n.id === `${step('showReady')}/${fstep('checkKeyInCabin')}`)).toMatchObject({
      artifactId: fstep('checkKeyInCabin'),
    })
  })

  it('keeps an unrealized step in the system lane, marked', () => {
    const f = expandRealizationFlow(fixture(), 'whitebox')
    expect(f.nodes.find((n) => n.id === step('askForBrake'))).toMatchObject({
      lane: 'system',
      unrealized: true,
    })
  })

  it('keeps a coarsely realized step in the lane of the first node of its flow', () => {
    const flowNodes = { [FLOW]: [IMMO, AUTH] }
    const f = expandRealizationFlow(
      fixture({
        realization: {
          stepRealizers: {},
          coarseSteps: { [step('checkKey')]: [FLOW], [step('showReady')]: [FLOW] },
          unrealizedSteps: [step('askForBrake')],
          realizerNodes: flowNodes,
          realizerFunctions: { [FLOW]: SEC },
          nodeFunctions: { [AUTH]: [SEC], [IMMO]: [SEC] },
        },
      }),
      'whitebox',
    )
    expect(f.nodes.find((n) => n.id === step('checkKey'))).toMatchObject({
      coarse: true,
      lane: IMMO,
      badge: '+1',
    })
    expect(f.nodes.find((n) => n.id === step('checkKey'))?.unrealized).toBeFalsy()
  })

  it('has one lane per function node, grouped under its function, between actors and system', () => {
    const f = expandRealizationFlow(fixture(), 'whitebox')
    expect(f.lanes.map((l) => l.id)).toEqual([DRIVER, AUTH, IMMO, 'system'])
    expect(f.lanes.map((l) => l.kind)).toEqual(['actor', 'node', 'node', 'system'])
    expect(lane(f, fstep('checkKeyInCabin'))).toBe(AUTH)
    expect(lane(f, fstep('releaseImmobilizer'))).toBe(IMMO)
    expect(f.lanes[1]).toMatchObject({ group: SEC, groupLabel: 'Security', label: 'auth' })
    expect(f.lanes[2]).toMatchObject({ group: SEC })
    expect(f.lanes[0].group).toBeUndefined()
  })

  it('puts a step without a performing node in the lane of its function', () => {
    const f = expandRealizationFlow(
      fixture({
        realization: {
          realizerNodes: { [fstep('checkKeyInCabin')]: [], [fstep('releaseImmobilizer')]: [IMMO] },
          nodeFunctions: { [IMMO]: [SEC] },
        },
      }),
      'whitebox',
    )
    expect(lane(f, fstep('checkKeyInCabin'))).toBe(SEC)
    expect(f.lanes.find((l) => l.id === SEC)).toMatchObject({ kind: 'function', label: 'Security' })
  })

  it('gives a step with several performers the first one and a +n badge', () => {
    const f = expandRealizationFlow(
      fixture({
        realization: {
          realizerNodes: { [fstep('checkKeyInCabin')]: [AUTH, IMMO], [fstep('releaseImmobilizer')]: [IMMO] },
        },
      }),
      'whitebox',
    )
    expect(f.nodes.find((n) => n.id === fstep('checkKeyInCabin'))).toMatchObject({ lane: AUTH, badge: '+1' })
    expect(f.nodes.find((n) => n.id === fstep('releaseImmobilizer'))?.badge).toBeUndefined()
  })
})

describe('logical', () => {
  it('uses the allocate target of the node as lane', () => {
    const f = expandRealizationFlow(fixture(), 'logical')
    expect(f.nodes.map((n) => n.id).sort()).toEqual(
      expandRealizationFlow(fixture(), 'whitebox').nodes.map((n) => n.id).sort(),
    )
    expect(f.lanes.map((l) => l.id)).toEqual([DRIVER, VC, 'system'])
    expect(f.lanes[1]).toMatchObject({ kind: 'part', label: 'vc' })
    expect(f.lanes[1].group).toBeUndefined()
    expect(lane(f, fstep('checkKeyInCabin'))).toBe(VC)
    expect(lane(f, fstep('releaseImmobilizer'))).toBe(VC)
  })

  it('puts a node with several targets in the first and adds +n', () => {
    const f = expandRealizationFlow(fixture({ laneTargets: { [AUTH]: [VC, BC], [IMMO]: [BC] } }), 'logical')
    expect(f.nodes.find((n) => n.id === fstep('checkKeyInCabin'))).toMatchObject({ lane: VC, badge: '+1' })
    expect(f.nodes.find((n) => n.id === fstep('releaseImmobilizer'))).toMatchObject({ lane: BC })
    expect(f.lanes.map((l) => l.id)).toEqual([DRIVER, VC, BC, 'system'])
  })

  it('has an "unallocated" lane for a node without allocate target', () => {
    const f = expandRealizationFlow(fixture({ laneTargets: { [AUTH]: [VC] } }), 'logical')
    expect(lane(f, fstep('releaseImmobilizer'))).toBe('unallocated')
    expect(f.lanes.map((l) => l.id)).toEqual([DRIVER, VC, 'unallocated', 'system'])
  })
})

describe('composite use case', () => {
  const START_UC = 'P::UC::Start'
  const DRIVE = 'P::UC::Drive'
  const calls = [
    { id: `${DRIVE}::include_Start`, calledUseCaseId: START_UC, viewId: 'V::StartFlow' },
    { id: `${DRIVE}::include_Unlock`, calledUseCaseId: 'P::UC::Unlock', viewId: null },
  ]
  function drive(): ViewPayload {
    const v = fixture({
      extra: [
        el(DRIVE, 'useCase'),
        el(calls[0].id, 'include', { name: 'include_Start', sourceId: DRIVE, targetId: START_UC }),
        el(calls[1].id, 'include', { name: 'include_Unlock', sourceId: DRIVE, targetId: 'P::UC::Unlock' }),
        el('P::UC::Unlock', 'useCase', { name: 'Unlock' }),
      ],
      realization: {
        useCaseId: DRIVE,
        actors: [],
        actorSteps: {},
        systemSteps: [],
        unrealizedSteps: [],
        stepRealizers: {},
        realizerNodes: {},
        realizerFunctions: {},
        nodeFunctions: {},
        calls,
      },
    })
    v.view = { ...v.view, rootArtifactId: DRIVE }
    return v
  }

  it('draws an include step as a call node, chained in declaration order', () => {
    for (const mode of ['blackbox', 'whitebox', 'logical'] as const) {
      const f = expandRealizationFlow(drive(), mode)
      const call = f.nodes.find((n) => n.id === calls[0].id)!
      expect(call).toMatchObject({
        kind: 'call',
        label: '▸ Start',
        calledUseCaseId: START_UC,
        calledViewId: 'V::StartFlow',
        lane: 'system',
      })
      expect(f.nodes.find((n) => n.id === calls[1].id)?.calledViewId).toBeNull()
      expect(f.nodes.find((n) => n.id === calls[1].id)?.label).toBe('▸ Unlock')
      const [first, second] = [calls[0].id, calls[1].id]
      expect(pairs(f)).toContain(`${first}>${second}`)
      const kinds = f.nodes.map((n) => n.kind).sort()
      expect(kinds).toEqual(['call', 'call', 'done', 'start'])
      expect(f.lanes.map((l) => l.id)).toEqual(['system'])
    }
  })
})

describe('a use case without successions', () => {
  it('chains its steps in declaration order between start and done', () => {
    const v = fixture({ successions: [] })
    delete v.semantic[step('start')]
    delete v.semantic[step('done')]
    const f = expandRealizationFlow(v, 'blackbox')
    const order = f.nodes.map((n) => n.kind)
    expect(order.filter((k) => k === 'start')).toHaveLength(1)
    expect(order.filter((k) => k === 'done')).toHaveLength(1)
    const next = new Map(f.edges.map((e) => [e.source, e.target]))
    const start = f.nodes.find((n) => n.kind === 'start')!.id
    const walk: string[] = []
    for (let id = next.get(start); id && walk.length < 20; id = next.get(id)) walk.push(id)
    expect(walk.slice(0, -1)).toEqual(['pressStart', 'checkKey', 'showReady', 'askForBrake'].map(step))
    expect(f.nodes.find((n) => n.id === walk.at(-1))?.kind).toBe('done')
  })
})

describe('what the use case reaches only through its function', () => {
  const projected = {
    stepRealizers: {},
    coarseSteps: {},
    unrealizedSteps: [],
    realizerNodes: {},
    realizerFunctions: {},
    nodeFunctions: {},
    functionNodes: { [AUTH]: SEC, [IMMO]: SEC },
    functionParts: { [VC]: SEC },
  }

  it('gives white box a marked lane per node, under its function, before the system lane', () => {
    const f = expandRealizationFlow(fixture({ realization: projected }), 'whitebox')
    expect(f.lanes.map((l) => l.id)).toEqual([DRIVER, AUTH, IMMO, 'system'])
    expect(f.lanes[1]).toMatchObject({ reach: 'function', group: SEC, groupLabel: 'Security', label: 'auth' })
    expect(f.lanes[0].reach).toBeUndefined()
    expect(f.lanes[3].reach).toBeUndefined()
  })

  it('gives logical a marked lane per part of those nodes', () => {
    const f = expandRealizationFlow(fixture({ realization: projected }), 'logical')
    expect(f.lanes.map((l) => l.id)).toEqual([DRIVER, VC, 'system'])
    expect(f.lanes[1]).toMatchObject({ reach: 'function', kind: 'part', label: 'vc' })
  })

  it('leaves black box alone, and does not move any step', () => {
    expect(expandRealizationFlow(fixture({ realization: projected }), 'blackbox').lanes.map((l) => l.id)).toEqual([
      DRIVER,
      'system',
    ])
    const plain = expandRealizationFlow(fixture({ realization: { ...projected, functionNodes: {}, functionParts: {} } }), 'whitebox')
    const withProjection = expandRealizationFlow(fixture({ realization: projected }), 'whitebox')
    expect(withProjection.nodes).toEqual(plain.nodes)
  })

  it('does not mark a lane a step already stands in', () => {
    const f = expandRealizationFlow(fixture({ realization: { functionNodes: { [AUTH]: SEC }, functionParts: {} } }), 'whitebox')
    expect(f.lanes.find((l) => l.id === AUTH)?.reach).toBeUndefined()
  })
})

describe('labels', () => {
  it('writes the steps of the use case and of the functions alike: camel case split, the qualifier kept', () => {
    const view = fixture()
    view.realizationLabels = { ...view.realizationLabels, [fstep('releaseImmobilizer')]: 'Security::releaseImmobilizer' }
    const f = expandRealizationFlow(view, 'whitebox')
    const label = (id: string) => f.nodes.find((n) => n.id === id)?.label
    expect(label(fstep('checkKeyInCabin'))).toBe('Check Key In Cabin')
    expect(label(fstep('releaseImmobilizer'))).toBe('Security::Release Immobilizer')
    expect(label(step('pressStart'))).toBe('Press Start')
  })
})

describe('what a node of the use case refines itself (the electric car form)', () => {
  const explicit = {
    stepRealizers: {},
    coarseSteps: {},
    unrealizedSteps: [],
    realizerNodes: {},
    realizerFunctions: {},
    nodeFunctions: { [AUTH]: [SEC] },
    explicitNodes: { [AUTH]: 'explicit' as const, [IMMO]: 'explicit' as const },
    explicitParts: { [VC]: 'explicit' as const },
  }

  it('gives white box a lane per node, marked as an own link, under its function', () => {
    const f = expandRealizationFlow(fixture({ realization: explicit }), 'whitebox')
    expect(f.lanes.map((l) => l.id)).toEqual([DRIVER, AUTH, IMMO, 'system'])
    expect(f.lanes[1]).toMatchObject({ reach: 'explicit', group: SEC, groupLabel: 'Security' })
    expect(f.lanes[2]).toMatchObject({ reach: 'explicit' })
    expect(f.lanes[2].group).toBeUndefined()
  })

  it('gives logical the lane of the part, also one no node of the use case is allocated to', () => {
    const f = expandRealizationFlow(fixture({ realization: explicit }), 'logical')
    expect(f.lanes.map((l) => l.id)).toEqual([DRIVER, VC, 'system'])
    expect(f.lanes[1]).toMatchObject({ reach: 'explicit', kind: 'part' })
    const bc = expandRealizationFlow(
      fixture({ realization: { ...explicit, explicitParts: { [VC]: 'explicit', [BC]: 'explicit' } } }),
      'logical',
    )
    expect(bc.lanes.map((l) => l.id)).toEqual([DRIVER, VC, BC, 'system'])
  })

  it('an own link wins over the projection, and black box has neither', () => {
    const both = { ...explicit, functionNodes: { [AUTH]: SEC } }
    expect(expandRealizationFlow(fixture({ realization: both }), 'whitebox').lanes[1].reach).toBe('explicit')
    expect(expandRealizationFlow(fixture({ realization: explicit }), 'blackbox').lanes.map((l) => l.id)).toEqual([
      DRIVER,
      'system',
    ])
  })
})

describe('a function step that refines an actor step', () => {
  // logStart (IMMO, vc) and checkKeyInCabin (AUTH, vc) both refine pressStart, given in reverse order.
  const refined = () =>
    fixture({
      realization: {
        stepRealizers: {
          [step('pressStart')]: [fstep('logStart'), fstep('checkKeyInCabin')],
          [step('showReady')]: [fstep('releaseImmobilizer')],
        },
        realizerNodes: {
          [fstep('checkKeyInCabin')]: [AUTH],
          [fstep('releaseImmobilizer')]: [IMMO],
          [fstep('logStart')]: [BC_NODE],
        },
        realizerFunctions: {
          [fstep('checkKeyInCabin')]: SEC,
          [fstep('releaseImmobilizer')]: SEC,
          [fstep('logStart')]: SEC,
        },
        nodeFunctions: { [AUTH]: [SEC], [IMMO]: [SEC], [BC_NODE]: [SEC] },
      },
      laneTargets: { [AUTH]: [VC], [IMMO]: [VC], [BC_NODE]: [BC] },
      extra: [el(BC_NODE, 'part')],
    })
  const BC_NODE = `${SEC}::locks`

  it('keeps the actor step in the actor lane and follows it with the chain, then the flow goes on', () => {
    const f = expandRealizationFlow(refined(), 'whitebox')
    expect(f.nodes.find((n) => n.id === step('pressStart'))).toMatchObject({ lane: DRIVER })
    // rank in the function flow: checkKeyInCabin before logStart, whatever the link order
    expect(pairs(f)).toEqual(
      [
        [step('start'), step('pressStart')],
        [step('pressStart'), fstep('checkKeyInCabin')],
        [fstep('checkKeyInCabin'), fstep('logStart')],
        [fstep('logStart'), step('checkKey')],
        [step('checkKey'), fstep('releaseImmobilizer')],
        [fstep('releaseImmobilizer'), step('done')],
      ]
        .map((p) => p.join('>'))
        .sort(),
    )
    expect(lane(f, fstep('checkKeyInCabin'))).toBe(AUTH)
    expect(lane(f, fstep('logStart'))).toBe(BC_NODE)
    expect(f.edges.some((e) => e.source === step('pressStart') && e.target === step('checkKey'))).toBe(false)
  })

  it('puts the chain in the lanes of the parts in logical', () => {
    const f = expandRealizationFlow(refined(), 'logical')
    expect(lane(f, step('pressStart'))).toBe(DRIVER)
    expect(lane(f, fstep('checkKeyInCabin'))).toBe(VC)
    expect(lane(f, fstep('logStart'))).toBe(BC)
  })

  it('leaves black box as written', () => {
    const f = expandRealizationFlow(refined(), 'blackbox')
    expect(f.nodes.map((n) => n.id)).not.toContain(fstep('checkKeyInCabin'))
    expect(pairs(f)).toContain([step('pressStart'), step('checkKey')].join('>'))
  })

  it('never marks the actor step unrealized or coarse', () => {
    const f = expandRealizationFlow(refined(), 'whitebox')
    const n = f.nodes.find((x) => x.id === step('pressStart'))!
    expect(n.unrealized).toBeFalsy()
    expect(n.coarse).toBeFalsy()
  })
})

describe('what the use case has only through the use cases it includes', () => {
  const INC = 'UC::StartVehicle'
  const included = {
    stepRealizers: {},
    coarseSteps: {},
    unrealizedSteps: [],
    realizerNodes: {},
    realizerFunctions: {},
    nodeFunctions: { [AUTH]: [SEC] },
    includedNodes: { [AUTH]: [INC] },
    includedParts: { [VC]: [INC] },
  }

  it('marks the node lane as included, with the names of the included use cases', () => {
    const f = expandRealizationFlow(fixture({ realization: included }), 'whitebox')
    expect(f.lanes.find((l) => l.id === AUTH)).toMatchObject({
      reach: 'included',
      includedUseCases: ['StartVehicle'],
      group: SEC,
    })
  })

  it('marks the part lane as included in logical mode', () => {
    const f = expandRealizationFlow(fixture({ realization: included }), 'logical')
    expect(f.lanes.find((l) => l.id === VC)).toMatchObject({ reach: 'included', kind: 'part' })
  })

  it('keeps a node that is also explicit explicit, and gives black box no lane', () => {
    const both = { ...included, explicitNodes: { [AUTH]: 'explicit' as const } }
    expect(expandRealizationFlow(fixture({ realization: both }), 'whitebox').lanes.find((l) => l.id === AUTH)?.reach).toBe(
      'explicit',
    )
    expect(expandRealizationFlow(fixture({ realization: included }), 'blackbox').lanes.map((l) => l.id)).toEqual([
      DRIVER,
      'system',
    ])
  })
})

describe('control nodes', () => {
  const fork = step('fork1')
  const join = step('rinsed')
  const merge = step('again')
  const ok = step('ok')
  const nodes = [
    el(fork, 'action', { typeRef: 'fork' }),
    el(join, 'action', { typeRef: 'join' }),
    el(merge, 'action', { typeRef: 'merge' }),
    el(ok, 'action', { typeRef: 'decide' }),
  ]
  const kind = (f: ReturnType<typeof expandRealizationFlow>, id: string) => f.nodes.find((n) => n.id === id)?.kind

  // pressStart (Driver) -> fork -> checkKey, askForBrake -> join -> showReady -> done
  const forked = () =>
    fixture({
      extra: nodes,
      successions: [
        succ(UC, 1, step('start'), step('pressStart')),
        succ(UC, 2, step('pressStart'), fork),
        succ(UC, 3, fork, step('checkKey')),
        succ(UC, 4, fork, step('askForBrake')),
        succ(UC, 5, step('checkKey'), join),
        succ(UC, 6, step('askForBrake'), join),
        succ(UC, 7, join, step('showReady')),
        succ(UC, 8, step('showReady'), step('done')),
      ],
    })

  it('keeps fork, join and merge as nodes of their own, with the successions through them', () => {
    const f = expandRealizationFlow(
      fixture({
        extra: nodes,
        successions: [
          succ(UC, 1, step('start'), merge),
          succ(UC, 2, merge, step('pressStart')),
          succ(UC, 3, step('pressStart'), fork),
          succ(UC, 4, fork, step('checkKey')),
          succ(UC, 5, step('checkKey'), join),
          succ(UC, 6, join, step('done')),
        ],
      }),
      'blackbox',
    )
    expect([kind(f, merge), kind(f, fork), kind(f, join)]).toEqual(['merge', 'fork', 'join'])
    expect(f.nodes.find((n) => n.id === fork)).toMatchObject({ label: '', artifactId: fork })
    expect(pairs(f)).toContain([step('pressStart'), fork].join('>'))
    expect(pairs(f)).toContain([join, step('done')].join('>'))
    // No lane of their own.
    expect(f.lanes.map((l) => l.id)).toEqual([DRIVER, 'system'])
  })

  it('fork and decide take the lane of what leads in; join and merge that of what follows', () => {
    const f = expandRealizationFlow(forked(), 'whitebox')
    expect(lane(f, fork)).toBe(DRIVER)
    // showReady is realized by releaseImmobilizer, in the immo lane.
    expect(lane(f, join)).toBe(IMMO)
    const m = expandRealizationFlow(
      fixture({
        extra: nodes,
        successions: [
          succ(UC, 1, step('start'), step('pressStart')),
          succ(UC, 2, step('pressStart'), merge),
          succ(UC, 3, merge, step('checkKey')),
          succ(UC, 4, step('checkKey'), ok),
          succ(UC, 5, ok, step('showReady'), 'if_ok_yes'),
          succ(UC, 6, ok, merge, 'if_ok_else'),
          succ(UC, 7, step('showReady'), step('done')),
        ],
      }),
      'whitebox',
    )
    expect(lane(m, merge)).toBe(AUTH)
    expect(lane(m, ok)).toBe(AUTH)
  })

  it('a control node right after an actor step with realizers takes the lane of the last realizer', () => {
    const f = expandRealizationFlow(
      fixture({
        extra: nodes,
        realization: {
          stepRealizers: {
            [step('pressStart')]: [fstep('logStart')],
            [step('checkKey')]: [fstep('checkKeyInCabin')],
          },
          realizerNodes: { [fstep('logStart')]: [IMMO], [fstep('checkKeyInCabin')]: [AUTH] },
        },
        successions: [
          succ(UC, 1, step('start'), step('pressStart')),
          succ(UC, 2, step('pressStart'), fork),
          succ(UC, 3, fork, step('checkKey')),
          succ(UC, 4, step('checkKey'), join),
          succ(UC, 5, join, step('done')),
        ],
      }),
      'whitebox',
    )
    expect(lane(f, fork)).toBe(IMMO)
  })

  it('writes a guard on the branch and hints yes for the guarded and no for the else branch', () => {
    const f = expandRealizationFlow(
      fixture({
        extra: nodes,
        successions: [
          succ(UC, 1, step('start'), step('pressStart')),
          succ(UC, 2, step('pressStart'), ok),
          { ...succ(UC, 3, ok, step('checkKey')), guard: 'valid' },
          { ...succ(UC, 4, ok, step('showReady')), isElse: true },
          succ(UC, 5, step('checkKey'), step('done')),
          succ(UC, 6, step('showReady'), step('done')),
        ],
      }),
      'blackbox',
    )
    const edge = (to: string) => f.edges.find((e) => e.source === ok && e.target === step(to))!
    expect(edge('checkKey')).toMatchObject({ label: '[valid]', hint: 'yes' })
    expect(edge('showReady')).toMatchObject({ label: '[else]', hint: 'no' })
  })

  it('draws the realizers of one step on parallel branches of a function flow one after the other', () => {
    const [fk, p, q] = ['fk', 'p', 'q'].map(fstep)
    const f = expandRealizationFlow(
      fixture({
        extra: [
          el(fk, 'action', { typeRef: 'fork' }),
          el(p, 'action'),
          el(q, 'action'),
          succ(FLOW, 10, fstep('start'), fk),
          succ(FLOW, 11, fk, p),
          succ(FLOW, 12, fk, q),
        ],
        realization: {
          stepRealizers: { [step('checkKey')]: [q, p] },
          realizerNodes: { [p]: [AUTH], [q]: [IMMO] },
          realizerFunctions: { [p]: SEC, [q]: SEC },
        },
      }),
      'whitebox',
    )
    // The two branches have one rank, so they keep the link order; the fork is not drawn.
    expect(pairs(f)).toContain([q, p].join('>'))
    expect(f.nodes.map((n) => n.id)).not.toContain(fk)
  })

  it('chained control nodes keep one lane: a merge and the fork behind it do not zig-zag', () => {
    const f = expandRealizationFlow(
      fixture({
        extra: nodes,
        successions: [
          succ(UC, 1, step('start'), step('pressStart')),
          succ(UC, 2, step('pressStart'), merge),
          succ(UC, 3, merge, fork),
          succ(UC, 4, fork, step('checkKey')),
          succ(UC, 5, fork, step('showReady')),
          succ(UC, 6, step('checkKey'), join),
          succ(UC, 7, step('showReady'), join),
          succ(UC, 8, join, step('done')),
        ],
      }),
      'whitebox',
    )
    // The merge takes the lane of what follows (the fork has none yet, so the step behind it),
    // and the fork then takes the lane its merge got, instead of going back to the actor.
    expect(lane(f, merge)).toBe(AUTH)
    expect(lane(f, fork)).toBe(lane(f, merge))
  })

  it('takes the opposite side when nothing real follows, and the fallback when nothing is near', () => {
    const f = expandRealizationFlow(
      fixture({
        extra: nodes,
        successions: [
          succ(UC, 1, step('start'), step('pressStart')),
          succ(UC, 2, step('pressStart'), merge),
          succ(UC, 3, merge, step('done')),
        ],
      }),
      'whitebox',
    )
    expect(lane(f, merge)).toBe(DRIVER)
    const alone = expandRealizationFlow(
      fixture({
        extra: [el(join, 'action', { typeRef: 'join' })],
        realization: { actors: [], actorSteps: {} },
        successions: [succ(UC, 1, step('start'), step('checkKey')), succ(UC, 2, step('checkKey'), step('done'))],
      }),
      'whitebox',
    )
    expect(lane(alone, join)).toBe('system')
  })

  it('does not walk round a loop to find the lane of a join', () => {
    const f = expandRealizationFlow(
      fixture({
        extra: nodes,
        successions: [
          succ(UC, 1, step('start'), step('pressStart')),
          succ(UC, 2, step('pressStart'), merge),
          succ(UC, 3, merge, fork),
          succ(UC, 4, fork, step('checkKey')),
          succ(UC, 5, fork, step('showReady')),
          succ(UC, 6, step('checkKey'), join),
          succ(UC, 7, step('showReady'), join),
          succ(UC, 8, join, ok),
          succ(UC, 9, ok, step('done'), 'if_ok_yes'),
          succ(UC, 10, ok, merge, 'if_ok_else'),
        ],
      }),
      'whitebox',
    )
    // Nothing real follows the join except through the loop back to the merge: it takes the
    // lane of the steps that lead into it, not the lane of the merge.
    expect([AUTH, IMMO]).toContain(lane(f, join))
    expect(lane(f, ok)).toBe(lane(f, join))
  })
})

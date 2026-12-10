import { describe, expect, it } from 'vitest'
import type {
  SemanticElement,
  ViewPayload,
  VisualizationEdge,
  VisualizationNode,
} from '../../api'
import { applyViewFilters, filterViewPayload, typeNames, type ViewFilterRow } from './viewFilters'

function el(
  partial: Partial<SemanticElement> & Pick<SemanticElement, 'id' | 'kind' | 'name'>,
): SemanticElement {
  return {
    parentId: null,
    typeRef: null,
    sourceId: null,
    targetId: null,
    children: [],
    fileId: null,
    ...partial,
  }
}

function node(id: string): VisualizationNode {
  return {
    artifactId: id,
    x: 0,
    y: 0,
    width: 100,
    height: 40,
    symbolRef: 'part',
    side: null,
    offset: null,
  }
}

function edge(id: string): VisualizationEdge {
  return {
    artifactId: id,
    routing: 'angular',
    waypoints: [],
  }
}

describe('applyViewFilters', () => {
  const engine = el({ id: 'Car::engine', kind: 'part', name: 'engine' })
  const wheel = el({ id: 'Car::wheel', kind: 'part', name: 'wheel' })
  const dep = el({
    id: 'Car::dep1',
    kind: 'dependency',
    name: 'uses',
    sourceId: 'Car::engine',
    targetId: 'Car::wheel',
  })
  const port = el({
    id: 'Car::engine::pwr',
    kind: 'port',
    name: 'pwr',
    parentId: 'Car::engine',
  })
  const engineWithPort = el({
    ...engine,
    children: ['Car::engine::pwr'],
  })

  it('does nothing when filters are empty or disabled', () => {
    const semantic = { [engine.id]: engine, [wheel.id]: wheel }
    const visualization = {
      nodes: { [engine.id]: node(engine.id), [wheel.id]: node(wheel.id) },
      edges: {},
    }
    const disabled: ViewFilterRow[] = [
      { id: '1', kind: 'part', namePattern: '*', enabled: false },
    ]
    const out = applyViewFilters(semantic, visualization, disabled)
    expect(Object.keys(out.semantic).sort()).toEqual(
      Object.keys(semantic).sort(),
    )
    expect(Object.keys(out.visualization.nodes).sort()).toEqual(
      Object.keys(visualization.nodes).sort(),
    )
  })

  it('hides matching kind + exact name', () => {
    const semantic = { [engine.id]: engine, [wheel.id]: wheel }
    const visualization = {
      nodes: { [engine.id]: node(engine.id), [wheel.id]: node(wheel.id) },
      edges: {},
    }
    const filters: ViewFilterRow[] = [
      { id: '1', kind: 'part', namePattern: 'engine', enabled: true },
    ]
    const out = applyViewFilters(semantic, visualization, filters)
    expect(out.semantic[engine.id]).toBeUndefined()
    expect(out.semantic[wheel.id]).toBeDefined()
    expect(out.visualization.nodes[engine.id]).toBeUndefined()
    expect(out.visualization.nodes[wheel.id]).toBeDefined()
  })

  it('hides via glob Eng*', () => {
    const eng = el({ id: 'Car::Engine', kind: 'part', name: 'Engine' })
    const engBlock = el({
      id: 'Car::EngineBlock',
      kind: 'part',
      name: 'EngineBlock',
    })
    const semantic = {
      [eng.id]: eng,
      [engBlock.id]: engBlock,
      [wheel.id]: wheel,
    }
    const visualization = {
      nodes: {
        [eng.id]: node(eng.id),
        [engBlock.id]: node(engBlock.id),
        [wheel.id]: node(wheel.id),
      },
      edges: {},
    }
    const filters: ViewFilterRow[] = [
      { id: '1', kind: 'part', namePattern: 'Eng*', enabled: true },
    ]
    const out = applyViewFilters(semantic, visualization, filters)
    expect(out.semantic[eng.id]).toBeUndefined()
    expect(out.semantic[engBlock.id]).toBeUndefined()
    expect(out.semantic[wheel.id]).toBeDefined()
  })

  it('hides a relation whose endpoint was hidden', () => {
    const semantic = {
      [engine.id]: engine,
      [wheel.id]: wheel,
      [dep.id]: dep,
    }
    const visualization = {
      nodes: { [engine.id]: node(engine.id), [wheel.id]: node(wheel.id) },
      edges: { [dep.id]: edge(dep.id) },
    }
    const filters: ViewFilterRow[] = [
      { id: '1', kind: 'part', namePattern: 'engine', enabled: true },
    ]
    const out = applyViewFilters(semantic, visualization, filters)
    expect(out.semantic[dep.id]).toBeUndefined()
    expect(out.visualization.edges[dep.id]).toBeUndefined()
  })

  it('hides a relation that matches by kind + name', () => {
    const semantic = {
      [engine.id]: engine,
      [wheel.id]: wheel,
      [dep.id]: dep,
    }
    const visualization = {
      nodes: { [engine.id]: node(engine.id), [wheel.id]: node(wheel.id) },
      edges: { [dep.id]: edge(dep.id) },
    }
    const filters: ViewFilterRow[] = [
      { id: '1', kind: 'dependency', namePattern: 'uses', enabled: true },
    ]
    const out = applyViewFilters(semantic, visualization, filters)
    expect(out.semantic[dep.id]).toBeUndefined()
    expect(out.semantic[engine.id]).toBeDefined()
    expect(out.visualization.edges[dep.id]).toBeUndefined()
  })

  it('hides ports by kind and removes them from parent children', () => {
    const semantic = {
      [engineWithPort.id]: engineWithPort,
      [port.id]: port,
    }
    const visualization = {
      nodes: {
        [engineWithPort.id]: node(engineWithPort.id),
        [port.id]: node(port.id),
      },
      edges: {},
    }
    const filters: ViewFilterRow[] = [
      { id: '1', kind: 'port', namePattern: '*', enabled: true },
    ]
    const out = applyViewFilters(semantic, visualization, filters)
    expect(out.semantic[port.id]).toBeUndefined()
    expect(out.semantic[engineWithPort.id]?.children).toEqual([])
    expect(out.visualization.nodes[port.id]).toBeUndefined()
  })

  it('hiding a part also hides its ports', () => {
    const semantic = {
      [engineWithPort.id]: engineWithPort,
      [port.id]: port,
    }
    const visualization = {
      nodes: {
        [engineWithPort.id]: node(engineWithPort.id),
        [port.id]: node(port.id),
      },
      edges: {},
    }
    const filters: ViewFilterRow[] = [
      { id: '1', kind: 'part', namePattern: 'engine', enabled: true },
    ]
    const out = applyViewFilters(semantic, visualization, filters)
    expect(out.semantic[engineWithPort.id]).toBeUndefined()
    expect(out.semantic[port.id]).toBeUndefined()
  })

  it('matchField stereotype hides by metadata keyword glob', () => {
    const energyDep = el({
      id: 'dep-energy',
      kind: 'dependency',
      name: 'dep1',
      sourceId: engine.id,
      targetId: wheel.id,
      metadataKeywords: ['Energy'],
    })
    const mountDep = el({
      id: 'dep-mount',
      kind: 'dependency',
      name: 'dep2',
      sourceId: engine.id,
      targetId: wheel.id,
      metadataKeywords: ['Mount'],
    })
    const semantic = {
      [engine.id]: engine,
      [wheel.id]: wheel,
      [energyDep.id]: energyDep,
      [mountDep.id]: mountDep,
    }
    const visualization = {
      nodes: { [engine.id]: node(engine.id), [wheel.id]: node(wheel.id) },
      edges: {
        [energyDep.id]: edge(energyDep.id),
        [mountDep.id]: edge(mountDep.id),
      },
    }
    const filters: ViewFilterRow[] = [
      {
        id: '1',
        kind: 'dependency',
        matchField: 'stereotype',
        namePattern: 'Ener*',
        enabled: true,
      },
    ]
    const out = applyViewFilters(semantic, visualization, filters)
    expect(out.semantic[energyDep.id]).toBeUndefined()
    expect(out.semantic[mountDep.id]).toBeDefined()
  })

  it('matchField any matches name or stereotype', () => {
    const energyDep = el({
      id: 'dep-energy',
      kind: 'dependency',
      name: 'dep1',
      sourceId: engine.id,
      targetId: wheel.id,
      metadataKeywords: ['Energy'],
    })
    const namedDep = el({
      id: 'dep-named',
      kind: 'dependency',
      name: 'EnergyLink',
      sourceId: engine.id,
      targetId: wheel.id,
      metadataKeywords: [],
    })
    const semantic = {
      [engine.id]: engine,
      [wheel.id]: wheel,
      [energyDep.id]: energyDep,
      [namedDep.id]: namedDep,
    }
    const visualization = {
      nodes: { [engine.id]: node(engine.id), [wheel.id]: node(wheel.id) },
      edges: {
        [energyDep.id]: edge(energyDep.id),
        [namedDep.id]: edge(namedDep.id),
      },
    }
    const filters: ViewFilterRow[] = [
      {
        id: '1',
        kind: 'dependency',
        matchField: 'any',
        namePattern: 'Energy*',
        enabled: true,
      },
    ]
    const out = applyViewFilters(semantic, visualization, filters)
    expect(out.semantic[energyDep.id]).toBeUndefined()
    expect(out.semantic[namedDep.id]).toBeUndefined()
  })
})

describe('type field', () => {
  const fixture = () => {
    const defn = { isDefinition: true }
    const list: SemanticElement[] = [
      el({ id: 'F::Function', kind: 'part', name: 'Function', ...defn }),
      el({ id: 'F::FunctionNode', kind: 'part', name: 'FunctionNode', ...defn }),
      el({
        id: 'F::Security',
        kind: 'part',
        name: 'Security',
        typeRef: 'Function',
        typeTargetId: 'F::Function',
        children: ['F::Security::auth'],
      }),
      el({
        id: 'F::Charging',
        kind: 'part',
        name: 'Charging',
        typeRef: 'Function',
        typeTargetId: 'F::Function',
      }),
      el({
        id: 'F::Security::auth',
        kind: 'part',
        name: 'auth',
        typeRef: 'FunctionNode',
        typeTargetId: 'F::FunctionNode',
        parentId: 'F::Security',
        children: ['F::Security::auth::p'],
      }),
      el({
        id: 'F::Security::auth::p',
        kind: 'port',
        name: 'p',
        parentId: 'F::Security::auth',
      }),
      el({
        id: 'F::dep1',
        kind: 'dependency',
        name: 'dep1',
        sourceId: 'F::Charging',
        targetId: 'F::Security',
        metadataKeywords: ['Energy'],
      }),
      el({
        id: 'F::spec1',
        kind: 'specialization',
        name: 'spec1',
        sourceId: 'F::Security',
        targetId: 'F::Function',
      }),
      el({
        id: 'L::sec',
        kind: 'part',
        name: 'sec',
        typeRef: 'Security',
        typeTargetId: 'F::Security',
      }),
      el({ id: 'L::vc', kind: 'part', name: 'vc' }),
    ]
    const semantic = Object.fromEntries(list.map((e) => [e.id, e]))
    const nodes = Object.fromEntries(list.map((e) => [e.id, node(e.id)]))
    return { semantic, visualization: { nodes, edges: {} } }
  }

  const row = (
    over: Partial<ViewFilterRow> & Pick<ViewFilterRow, 'matchField' | 'namePattern'>,
  ): ViewFilterRow => ({ id: 'r', kind: 'part', enabled: true, ...over })

  const hidden = (
    rows: ViewFilterRow[],
    opts?: Parameters<typeof applyViewFilters>[3],
    f = fixture(),
  ) => {
    const out = applyViewFilters(f.semantic, f.visualization, rows, opts)
    return Object.keys(f.semantic).filter((id) => !out.semantic[id])
  }

  it('matches the written typeRef', () => {
    const h = hidden([row({ matchField: 'type', namePattern: 'FunctionNode' })])
    expect(h).toContain('F::Security::auth')
    expect(h).toContain('F::Security::auth::p')
    expect(h).not.toContain('F::Security')
  })

  it('matches the last segment of a qualified typeRef', () => {
    const f = fixture()
    f.semantic['F::Security::auth'] = {
      ...f.semantic['F::Security::auth'],
      typeRef: 'F::FunctionNode',
      typeTargetId: null,
    }
    const h = hidden([row({ matchField: 'type', namePattern: 'FunctionNode' })], undefined, f)
    expect(h).toContain('F::Security::auth')
  })

  it('follows the specialization chain', () => {
    const h = hidden([row({ matchField: 'type', namePattern: 'Function' })])
    expect(h).toContain('L::sec')
    expect(h).toContain('F::Security')
  })

  it('resolves types outside the view through modelSemantic', () => {
    const f = fixture()
    const model = { ...f.semantic }
    delete f.semantic['F::Security']
    delete f.semantic['F::Security::auth']
    delete f.semantic['F::Security::auth::p']
    const rows = [row({ matchField: 'type', namePattern: 'Function' })]
    expect(hidden(rows, undefined, f)).not.toContain('L::sec')
    const f2 = { semantic: { ...f.semantic }, visualization: f.visualization }
    expect(hidden(rows, { modelSemantic: model }, f2)).toContain('L::sec')
  })

  it('does not match the definition itself', () => {
    const h = hidden([row({ matchField: 'type', namePattern: 'Function' })])
    expect(h).not.toContain('F::Function')
  })

  it('stops at a cycle', () => {
    const f = fixture()
    f.semantic['F::Function'] = {
      ...f.semantic['F::Function'],
      typeRef: 'FunctionNode',
      typeTargetId: 'F::FunctionNode',
    }
    f.semantic['F::FunctionNode'] = {
      ...f.semantic['F::FunctionNode'],
      typeRef: 'Function',
      typeTargetId: 'F::Function',
    }
    const names = typeNames(f.semantic['F::Function'], f.semantic)
    expect(names).toEqual(['FunctionNode', 'F::FunctionNode'])
    expect(
      hidden([row({ matchField: 'type', namePattern: 'Nope' })], undefined, f),
    ).not.toContain('F::Function')
  })

  it('matches the qualified name of a definition in the chain', () => {
    const h = hidden([row({ matchField: 'type', namePattern: 'F::Function' })])
    expect(h).toEqual(expect.arrayContaining(['F::Security', 'F::Charging', 'L::sec']))
    expect(h).not.toContain('F::Function')
  })

  it('uses the written typeRef of a definition whose type did not resolve', () => {
    const f = fixture()
    f.semantic['F::Security'] = {
      ...f.semantic['F::Security'],
      typeRef: 'Lib::Function',
      typeTargetId: null,
    }
    const h = hidden([row({ matchField: 'type', namePattern: 'Function' })], undefined, f)
    expect(h).toContain('L::sec')
    expect(hidden([row({ matchField: 'type', namePattern: 'Lib::Function' })], undefined, f)).toContain('L::sec')
  })

  it('an unknown field acts as name', () => {
    const h = hidden([
      row({ matchField: 'role' as ViewFilterRow['matchField'], namePattern: 'vc' }),
    ])
    expect(h).toEqual(['L::vc'])
  })

  it('glob on type', () => {
    const h = hidden([row({ matchField: 'type', namePattern: 'Function*' })])
    expect(h).toEqual(expect.arrayContaining(['F::Security', 'F::Charging', 'F::Security::auth']))
  })

  it('any covers name, stereotype and type', () => {
    const h = hidden([row({ matchField: 'any', namePattern: 'Function' })])
    expect(h).toContain('F::Function')
    expect(h).toContain('F::Security')
    expect(h).toContain('F::Charging')
    // auth (FunctionNode) is not matched by itself, only hidden as a child of Security.
    const f = fixture()
    f.semantic['F::Security'] = {
      ...f.semantic['F::Security'],
      name: 'Other',
      typeRef: null,
      typeTargetId: null,
    }
    expect(
      hidden([row({ matchField: 'any', namePattern: 'Function' })], undefined, f),
    ).not.toContain('F::Security::auth')
  })

  it('typeNames lists typeRef, its last segment and the chain without duplicates', () => {
    const f = fixture()
    const sec = { ...f.semantic['L::sec'], typeRef: 'F::Security' }
    expect(typeNames(sec, f.semantic)).toEqual([
      'F::Security',
      'Security',
      'Function',
      'F::Function',
    ])
  })

  describe('include rows', () => {
    const inc = (
      matchField: ViewFilterRow['matchField'],
      namePattern: string,
      over: Partial<ViewFilterRow> = {},
    ): ViewFilterRow =>
      row({ id: `i-${matchField}-${namePattern}`, mode: 'include', matchField, namePattern, ...over })
    const exc = (
      matchField: ViewFilterRow['matchField'],
      namePattern: string,
    ): ViewFilterRow =>
      row({ id: `e-${matchField}-${namePattern}`, mode: 'exclude', matchField, namePattern })

    it('missing mode means exclude', () => {
      const legacy = row({ matchField: 'type', namePattern: 'FunctionNode' })
      const explicit = { ...legacy, mode: 'exclude' as const }
      expect(hidden([legacy])).toEqual(hidden([explicit]))
      expect(hidden([legacy])).toContain('F::Security::auth')
    })

    it('include keeps only matching elements of its kind', () => {
      const h = hidden([inc('type', 'Function')], { modelSemantic: undefined })
      expect(h).not.toContain('F::Security')
      expect(h).not.toContain('F::Charging')
      expect(h).not.toContain('L::sec')
      expect(h).toContain('F::Function')
      expect(h).toContain('F::FunctionNode')
      expect(h).toContain('L::vc')
      expect(h).toContain('F::Security::auth')
      expect(h).toContain('F::Security::auth::p')
      expect(h).not.toContain('F::dep1')
      expect(h).toContain('F::spec1')
    })

    it('include leaves other kinds untouched', () => {
      const f = fixture()
      f.semantic['F::Security::sp'] = el({
        id: 'F::Security::sp',
        kind: 'port',
        name: 'sp',
        parentId: 'F::Security',
      })
      const h = hidden([inc('type', 'Function')], undefined, f)
      expect(h).not.toContain('F::Security::sp')
      expect(h).not.toContain('F::dep1')
    })

    it('include keeps ancestors of a match', () => {
      const h = hidden([inc('type', 'FunctionNode')])
      expect(h).not.toContain('F::Security::auth')
      expect(h).not.toContain('F::Security')
      expect(h).toContain('F::Charging')
    })

    it('several include rows of one kind are OR', () => {
      const h = hidden([inc('type', 'Function'), inc('name', 'vc')])
      expect(h).not.toContain('F::Security')
      expect(h).not.toContain('L::vc')
      expect(h).toContain('F::Function')
    })

    it('exclude wins over include', () => {
      const h = hidden([inc('type', 'Function*'), exc('name', 'Security')])
      expect(h).toContain('F::Security')
      expect(h).toContain('F::Security::auth')
      expect(h).toContain('F::Security::auth::p')
      expect(h).not.toContain('F::Charging')
    })

    it('an excluded ancestor hides an included descendant', () => {
      const h = hidden([inc('type', 'FunctionNode'), exc('name', 'Security')])
      expect(h).toContain('F::Security::auth')
    })

    it('a disabled include row does not restrict', () => {
      expect(hidden([inc('type', 'Function', { enabled: false })])).toEqual([])
    })

    const withRoots = () => {
      const f = fixture()
      f.semantic['F'] = el({ id: 'F', kind: 'package', name: 'F' })
      f.semantic['F::req1'] = el({ id: 'F::req1', kind: 'requirement', name: 'Range' })
      f.semantic['F::req2'] = el({ id: 'F::req2', kind: 'requirement', name: 'Other' })
      return f
    }

    it('include keeps an expose root of another kind', () => {
      const h = hidden([inc('type', 'Function')], { keepIds: ['F'] }, withRoots())
      expect(h).not.toContain('F')
    })

    it('include keeps an exposed part root only when it matches', () => {
      const h = hidden([inc('type', 'Function')], { keepIds: ['F::Function'] })
      expect(h).toContain('F::Function')
    })

    it('include hides exposed roots of its kind that do not match', () => {
      const h = hidden(
        [inc('name', 'Range', { kind: 'requirement' })],
        { keepIds: ['F', 'F::req1', 'F::req2'] },
        withRoots(),
      )
      expect(h).toContain('F::req2')
      expect(h).not.toContain('F::req1')
      expect(h).not.toContain('F')
    })

    it('a hide row still hides an expose root', () => {
      const h = hidden([exc('name', 'Function')], { keepIds: ['F::Function'] })
      expect(h).toContain('F::Function')
    })

    it('include on a relation kind', () => {
      const f = fixture()
      f.semantic['F::dep2'] = el({
        id: 'F::dep2',
        kind: 'dependency',
        name: 'dep2',
        sourceId: 'F::Security',
        targetId: 'F::Charging',
        metadataKeywords: ['Other'],
      })
      const h = hidden(
        [inc('stereotype', 'Energy', { kind: 'dependency' })],
        undefined,
        f,
      )
      expect(h).toEqual(['F::dep2'])
    })

    it('filterViewPayload keeps expose roots of other kinds under include', () => {
      const view = payload([inc('type', 'Function')])
      view.semantic['F'] = el({ id: 'F', kind: 'package', name: 'F' })
      view.exposeRootIds = ['F']
      const out = filterViewPayload(view)
      expect(out.semantic['F']).toBeDefined()
      expect(out.semantic['F::Function']).toBeUndefined()
      expect(out.semantic['F::Security']).toBeDefined()
    })
  })

  const payload = (rows: ViewFilterRow[]): ViewPayload => {
    const f = fixture()
    return {
      view: { id: 'V', name: 'V' },
      exposeRootIds: ['F::Function'],
      diagramMode: 'structure',
      viewFilters: rows,
      semantic: f.semantic,
      visualization: f.visualization,
    } as unknown as ViewPayload
  }

  it('filterViewPayload applies viewFilters and keeps the rest of the payload', () => {
    const rows = [row({ matchField: 'type', namePattern: 'FunctionNode' })]
    const view = payload(rows)
    const out = filterViewPayload(view)
    expect(out.viewFilters).toBe(rows)
    expect(out.diagramMode).toBe('structure')
    expect(out.exposeRootIds).toEqual(['F::Function'])
    expect(out.semantic['F::Security::auth']).toBeUndefined()
    expect(out.visualization.nodes['F::Security::auth']).toBeUndefined()
    expect(out.semantic['F::Security']).toBeDefined()
  })

  it('filterViewPayload passes modelSemantic for type chains', () => {
    const rows = [row({ matchField: 'type', namePattern: 'Function' })]
    const view = payload(rows)
    const model = { ...view.semantic }
    delete view.semantic['F::Security']
    expect(filterViewPayload(view).semantic['L::sec']).toBeDefined()
    expect(filterViewPayload(view, model).semantic['L::sec']).toBeUndefined()
  })
})

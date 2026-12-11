import { describe, expect, it } from 'vitest'
import {
  BAR_MIN_LENGTH,
  BAR_THICKNESS,
  DECISION_NODE_SIZE,
  MERGE_NODE_SIZE,
  PSEUDO_NODE_SIZE,
  fixedActionNodeSize,
  barDirection,
  savedBarSpan,
} from './actionNodeSize'

describe('fixedActionNodeSize', () => {
  it('draws start and done as small circles', () => {
    expect(fixedActionNodeSize({ isStart: true })).toEqual({
      width: PSEUDO_NODE_SIZE,
      height: PSEUDO_NODE_SIZE,
    })
    expect(fixedActionNodeSize({ isDone: true })).toEqual({
      width: PSEUDO_NODE_SIZE,
      height: PSEUDO_NODE_SIZE,
    })
    expect(PSEUDO_NODE_SIZE).toBeLessThan(40)
  })

  it('gives a decision its diamond size', () => {
    expect(fixedActionNodeSize({ isDecision: true })).toEqual(DECISION_NODE_SIZE)
  })

  it('leaves an action box to its caller', () => {
    expect(fixedActionNodeSize({})).toBeNull()
  })
})

describe('fixedActionNodeSize for a bar', () => {
  it('is thin across the flow and at least 80 long, or as long as its span', () => {
    expect(BAR_THICKNESS).toBe(8)
    expect(BAR_MIN_LENGTH).toBe(80)
    expect(fixedActionNodeSize({ isBar: true, flowDir: 'TD' })).toEqual({ width: 80, height: 8 })
    expect(fixedActionNodeSize({ isBar: true, flowDir: 'TD', span: 50 })).toEqual({ width: 80, height: 8 })
    expect(fixedActionNodeSize({ isBar: true, flowDir: 'TD', span: 300 })).toEqual({ width: 300, height: 8 })
  })

  it('stands upright in LR', () => {
    expect(fixedActionNodeSize({ isBar: true, flowDir: 'LR', span: 300 })).toEqual({ width: 8, height: 300 })
    expect(fixedActionNodeSize({ isBar: true })).toEqual({ width: 8, height: 80 })
  })

  it('gives a merge its own small diamond', () => {
    expect(MERGE_NODE_SIZE).toEqual({ width: 48, height: 48 })
    expect(fixedActionNodeSize({ isMerge: true })).toEqual(MERGE_NODE_SIZE)
  })
})

describe('savedBarSpan', () => {
  it('takes the length of a saved size and never its thickness', () => {
    expect(savedBarSpan({ width: 260, height: 8 })).toBe(260)
    expect(savedBarSpan({ width: 8, height: 260 })).toBe(260)
  })

  it('ignores a saved size that is no bar length', () => {
    expect(savedBarSpan({ width: 30, height: 30 })).toBeUndefined()
    expect(savedBarSpan(undefined)).toBeUndefined()
    expect(savedBarSpan({})).toBeUndefined()
  })
})

describe('barDirection', () => {
  it('reads TD from a wide bar and LR from a tall one', () => {
    expect(barDirection({ width: 460, height: 8 })).toBe('TD')
    expect(barDirection({ width: 8, height: 460 })).toBe('LR')
    expect(barDirection({ width: 80, height: 10 })).toBe('TD')
  })

  it('says nothing of a box that is no bar, such as the diamond or box a legacy view saved', () => {
    expect(barDirection({ width: 120, height: 80 })).toBeNull()
    expect(barDirection({ width: 150, height: 56 })).toBeNull()
    expect(barDirection({ width: 8, height: 8 })).toBeNull()
    expect(barDirection({})).toBeNull()
    expect(barDirection(undefined)).toBeNull()
  })
})

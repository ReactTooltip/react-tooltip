import React from 'react'
import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom'
import { autoUpdate } from '@floating-ui/dom'
import { TooltipController } from '../components/TooltipController'
import {
  flushPendingTimers,
  hoverAnchor,
  unhoverAnchor,
  waitForTooltip,
  waitForTooltipToClose,
} from './test-utils'

jest.mock('@floating-ui/dom', () => {
  const originalModule = jest.requireActual('@floating-ui/dom')
  return { ...originalModule, autoUpdate: jest.fn(() => jest.fn()) }
})

describe('tooltip positioning observer lifecycle', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
  })
  afterEach(() => {
    flushPendingTimers()
    jest.useRealTimers()
  })

  test.each(['close', 'hide', 'remove-content'])(
    'cleans up when removed by %s and observes the replacement tooltip',
    async (removal) => {
      const example = (hidden = false, content = 'Example tooltip') => (
        <>
          <button data-tooltip-id="observer-lifecycle">Anchor</button>
          <TooltipController id="observer-lifecycle" content={content} hidden={hidden} />
        </>
      )
      const { rerender } = render(example())
      const anchor = screen.getByRole('button')
      hoverAnchor(anchor, 100)
      const firstTooltip = await waitForTooltip('observer-lifecycle')
      expect(autoUpdate).toHaveBeenCalled()
      const cleanup = autoUpdate.mock.results[autoUpdate.mock.results.length - 1].value

      if (removal === 'close') {
        unhoverAnchor(anchor)
      } else {
        rerender(removal === 'hide' ? example(true) : example(false, null))
      }
      await waitForTooltipToClose('observer-lifecycle')
      expect(cleanup).toHaveBeenCalledTimes(1)

      if (removal === 'close') {
        hoverAnchor(anchor, 100)
      } else {
        rerender(example())
      }
      const replacementTooltip = await waitForTooltip('observer-lifecycle')
      expect(replacementTooltip).not.toBe(firstTooltip)
      expect(autoUpdate).toHaveBeenLastCalledWith(
        anchor,
        replacementTooltip,
        expect.any(Function),
        expect.any(Object),
      )
    },
  )
})

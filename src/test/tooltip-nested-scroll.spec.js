import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom'
import { TooltipController } from '../components/TooltipController'
import {
  advanceTimers,
  flushPendingTimers,
  hoverAnchor,
  waitForTooltip,
  waitForTooltipToClose,
} from './test-utils'

jest.mock('@floating-ui/dom', () => {
  const originalModule = jest.requireActual('@floating-ui/dom')
  return { ...originalModule, autoUpdate: jest.fn(() => jest.fn()) }
})

describe('global scroll close with nested scrolling containers', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => {
    flushPendingTimers()
    jest.useRealTimers()
  })

  test.each(['outer', 'inner', 'window'])('closes when %s scrolls', async (target) => {
    render(
      <div data-testid="outer" style={{ overflow: 'auto' }}>
        <div data-testid="inner" style={{ overflow: 'auto' }}>
          <button data-tooltip-id="nested-scroll">Anchor</button>
          <TooltipController
            id="nested-scroll"
            content="Nested scrolling tooltip"
            globalCloseEvents={{ scroll: true }}
          />
        </div>
      </div>,
    )
    hoverAnchor(screen.getByRole('button'), 100)
    await waitForTooltip('nested-scroll')
    fireEvent.scroll(target === 'window' ? window : screen.getByTestId(target))
    await waitForTooltipToClose('nested-scroll')
  })

  test('stops closing on scroll when the global scroll event is disabled', async () => {
    const renderTooltip = (scroll) => (
      <div data-testid="outer" style={{ overflow: 'auto' }}>
        <div style={{ overflow: 'auto' }}>
          <button data-tooltip-id="toggle-scroll">Anchor</button>
          <TooltipController
            id="toggle-scroll"
            content="Toggle scroll close"
            globalCloseEvents={{ scroll }}
          />
        </div>
      </div>
    )
    const { rerender } = render(renderTooltip(true))
    hoverAnchor(screen.getByRole('button'), 100)
    const tooltip = await waitForTooltip('toggle-scroll')
    await waitFor(() => expect(tooltip).toHaveClass('react-tooltip__show'))
    rerender(renderTooltip(false))
    fireEvent.scroll(screen.getByTestId('outer'))
    flushPendingTimers()
    expect(tooltip).toHaveClass('react-tooltip__show')
  })

  test.each(['tooltip', 'content', 'unrelated'])(
    'keeps a clickable tooltip open when %s scrolls',
    async (target) => {
      render(
        <>
          <button data-tooltip-id="clickable-scroll">Anchor</button>
          <div data-testid="unrelated" style={{ overflow: 'auto' }}>
            Other panel
          </div>
          <TooltipController
            id="clickable-scroll"
            clickable
            globalCloseEvents={{ scroll: true }}
            content={
              <div data-testid="content" style={{ overflow: 'auto' }}>
                Scrollable content
              </div>
            }
          />
        </>,
      )
      hoverAnchor(screen.getByRole('button'), 100)
      const tooltip = await waitForTooltip('clickable-scroll')
      await waitFor(() => expect(tooltip).toHaveClass('react-tooltip__show'))
      fireEvent.scroll(target === 'tooltip' ? tooltip : screen.getByTestId(target))
      advanceTimers(100)
      expect(tooltip).toHaveClass('react-tooltip__show')
    },
  )
})

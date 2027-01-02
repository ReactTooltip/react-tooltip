import React from 'react'
import { act, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom'
import { TooltipController } from '../components/TooltipController'
import { advanceTimers, flushPendingTimers, hoverAnchor, unhoverAnchor } from './test-utils'

jest.mock('@floating-ui/dom', () => {
  const originalModule = jest.requireActual('@floating-ui/dom')
  return {
    ...originalModule,
    autoUpdate: jest.fn(() => jest.fn()),
  }
})

const TOOLTIP_ID = 'delay-show-test'

const DelayedTooltip = ({ first, second, ...tooltipProps }) => (
  <>
    <span data-tooltip-id={TOOLTIP_ID} data-tooltip-delay-show={first}>
      First
    </span>
    <span data-tooltip-id={TOOLTIP_ID} data-tooltip-delay-show={second}>
      Second
    </span>
    <TooltipController id={TOOLTIP_ID} content="Delay Show Test" {...tooltipProps} />
  </>
)

const first = () => screen.getByText('First')
const second = () => screen.getByText('Second')

// `aria-describedby` is set on the anchor the tooltip is showing for
const shownFor = () =>
  [first(), second()]
    .filter((anchor) => anchor.getAttribute('aria-describedby') === TOOLTIP_ID)
    .map((anchor) => anchor.textContent)
    .join()

const leave = (anchor) => {
  unhoverAnchor(anchor, 100)
  advanceTimers(500)
}

describe('delay show', () => {
  let afterShow

  beforeEach(() => {
    jest.useFakeTimers()
    afterShow = jest.fn()
  })

  afterEach(() => {
    flushPendingTimers()
    jest.useRealTimers()
  })

  test('stays closed when delayShow changes after leaving before the tooltip showed', () => {
    const { rerender } = render(<DelayedTooltip delayShow={300} afterShow={afterShow} />)

    hoverAnchor(first(), 100)
    leave(first())
    rerender(<DelayedTooltip delayShow={200} afterShow={afterShow} />)
    advanceTimers(500)

    expect(afterShow).not.toHaveBeenCalled()
  })

  test('stays closed when delayShow changes after the tooltip showed and was left', () => {
    const { rerender } = render(<DelayedTooltip delayShow={300} afterShow={afterShow} />)

    hoverAnchor(first(), 400)
    expect(shownFor()).toBe('First')
    leave(first())
    rerender(<DelayedTooltip delayShow={0} afterShow={afterShow} />)
    advanceTimers(500)

    expect(afterShow).toHaveBeenCalledTimes(1)
    expect(shownFor()).toBe('')
  })

  test.each([
    ['the same anchor', first],
    ['another anchor', second],
  ])('stays closed when delayShow changes after autoClose hid it on %s', (_, target) => {
    const props = { autoClose: 100, afterShow }
    const { rerender } = render(<DelayedTooltip delayShow={300} {...props} />)

    hoverAnchor(first(), 50)
    if (target() !== first()) {
      unhoverAnchor(first())
      hoverAnchor(target())
    }
    advanceTimers(350)
    expect(shownFor()).toBe(target().textContent)
    advanceTimers(150)
    advanceTimers(500)
    expect(shownFor()).toBe('')

    rerender(<DelayedTooltip delayShow={200} {...props} />)
    advanceTimers(250)

    expect(afterShow).toHaveBeenCalledTimes(1)
  })

  test('waits for data-tooltip-delay-show on the first hover', () => {
    render(<DelayedTooltip first={300} />)

    hoverAnchor(first(), 250)
    expect(shownFor()).toBe('')
    advanceTimers(100)
    expect(shownFor()).toBe('First')
  })

  test.each([
    ['shorter to longer', 100, 500, undefined],
    ['longer to shorter', 500, 100, undefined],
    ['an attribute to the delayShow prop', 500, undefined, 100],
    ['the delayShow prop to an attribute', undefined, 500, 100],
  ])('waits for the delay of the anchor moved to, from %s', (_, a, b, delayShow) => {
    render(<DelayedTooltip first={a} second={b} delayShow={delayShow} />)

    hoverAnchor(first(), (a ?? delayShow) + 50)
    expect(shownFor()).toBe('First')
    leave(first())

    hoverAnchor(second(), (b ?? delayShow) - 50)
    expect(shownFor()).toBe('')
    advanceTimers(100)
    expect(shownFor()).toBe('Second')
  })

  test('shows at once on an anchor without a delay after one that had it', () => {
    render(<DelayedTooltip first={500} />)

    hoverAnchor(first(), 550)
    leave(first())

    hoverAnchor(second(), 50)
    expect(shownFor()).toBe('Second')
  })

  test('drops the pending show of another anchor when showing at once', () => {
    render(<DelayedTooltip first={300} autoClose={100} afterShow={afterShow} />)

    hoverAnchor(first(), 50)
    hoverAnchor(second(), 50)
    expect(shownFor()).toBe('Second')
    advanceTimers(150)
    advanceTimers(500)

    expect(afterShow).toHaveBeenCalledTimes(1)
  })

  test('restarts a pending show with the new delayShow', () => {
    const { rerender } = render(<DelayedTooltip delayShow={500} />)

    hoverAnchor(first(), 100)
    rerender(<DelayedTooltip delayShow={100} />)
    advanceTimers(150)
    expect(shownFor()).toBe('First')
  })

  test('restarts a pending show with the new data-tooltip-delay-show', async () => {
    const { rerender } = render(<DelayedTooltip first={500} />)

    hoverAnchor(first(), 100)
    rerender(<DelayedTooltip first={100} />)
    await act(async () => {})
    advanceTimers(150)
    expect(shownFor()).toBe('First')
  })

  test('keeps the anchor moved to when delayShow changes while waiting', () => {
    const { rerender } = render(<DelayedTooltip delayShow={500} />)

    hoverAnchor(first(), 100)
    unhoverAnchor(first())
    hoverAnchor(second(), 100)
    rerender(<DelayedTooltip delayShow={200} />)
    advanceTimers(150)
    expect(shownFor()).toBe('')
    advanceTimers(100)
    expect(shownFor()).toBe('Second')
  })

  test('drops a pending move to another anchor on an immediate imperative open', () => {
    const tooltipRef = React.createRef()
    render(<DelayedTooltip second={500} ref={tooltipRef} />)

    hoverAnchor(first(), 50)
    expect(shownFor()).toBe('First')
    unhoverAnchor(first())
    hoverAnchor(second(), 100)
    act(() => tooltipRef.current.open())
    advanceTimers(600)

    expect(shownFor()).toBe('First')
  })

  test('keeps the delay given to an imperative open when the anchor has its own', () => {
    const tooltipRef = React.createRef()
    render(<DelayedTooltip first={100} ref={tooltipRef} imperativeModeOnly />)
    first().id = 'first-anchor'

    act(() => tooltipRef.current.open({ anchorSelect: '#first-anchor', delay: 500 }))
    advanceTimers(450)
    expect(shownFor()).toBe('')
    advanceTimers(100)
    expect(shownFor()).toBe('First')
  })
})

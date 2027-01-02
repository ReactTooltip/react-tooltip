import React, {
  useEffect,
  useMemo,
  useState,
  useRef,
  useCallback,
  useImperativeHandle,
  memo,
} from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import { useIsomorphicLayoutEffect, computeTooltipPosition, clearTimeoutRef } from '../../utils'
import type { IComputedPosition } from '../../utils'
import coreStyles from './core-styles.module.css'
import styles from './styles.module.css'
import useTooltipAnchors from './use-tooltip-anchors'
import useTooltipEvents from './use-tooltip-events'
import useTooltipRemoval from './use-tooltip-removal'
import type { IPosition, ITooltip, TooltipImperativeOpenOptions } from './TooltipTypes'

const getAnchorDelayShow = (anchor: Element, defaultDelayShow: number) => {
  const anchorDelayShow = anchor.getAttribute('data-tooltip-delay-show')
  return anchorDelayShow == null ? defaultDelayShow : Number(anchorDelayShow)
}

const Tooltip = ({
  // props
  forwardRef,
  id,
  className,
  classNameArrow,
  variant = 'dark',
  portalRoot,
  anchorSelect,
  place = 'top',
  offset = 10,
  openOnClick = false,
  positionStrategy = 'absolute',
  middlewares,
  wrapper: WrapperElement,
  delayShow = 0,
  defaultDelayShow = 0,
  delayHide = 0,
  autoClose,
  float = false,
  hidden = false,
  noArrow = false,
  clickable = false,
  openEvents,
  closeEvents,
  globalCloseEvents,
  imperativeModeOnly,
  style: externalStyles,
  position,
  afterShow,
  afterHide,
  disableTooltip,
  // props handled by controller
  content,
  contentWrapperRef,
  isOpen,
  defaultIsOpen = false,
  setIsOpen,
  previousActiveAnchor,
  activeAnchor,
  setActiveAnchor,
  border,
  opacity,
  arrowColor,
  arrowSize = 8,
  role = 'tooltip',
}: ITooltip) => {
  const tooltipRef = useRef<HTMLElement>(null)
  const tooltipArrowRef = useRef<HTMLElement>(null)
  const tooltipShowDelayTimerRef = useRef<NodeJS.Timeout | null>(null)
  const tooltipHideDelayTimerRef = useRef<NodeJS.Timeout | null>(null)
  const tooltipAutoCloseTimerRef = useRef<NodeJS.Timeout | null>(null)
  const [computedPosition, setComputedPosition] = useState<IComputedPosition>({
    tooltipStyles: {},
    tooltipArrowStyles: {},
    place,
  })
  const [show, setShow] = useState(false)
  const [showRequested, setShowRequested] = useState(false)
  const [rendered, setRendered] = useState(false)
  const [imperativeOptions, setImperativeOptions] = useState<TooltipImperativeOpenOptions | null>(
    null,
  )
  const wasShowing = useRef(false)
  const lastFloatPosition = useRef<IPosition | null>(null)
  const hoveringTooltip = useRef(false)
  const mounted = useRef(false)
  const virtualElementRef = useRef({
    getBoundingClientRect: () => ({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    }),
  })

  /**
   * useLayoutEffect runs before useEffect,
   * but should be used carefully because of caveats
   * https://beta.reactjs.org/reference/react/useLayoutEffect#caveats
   */
  useIsomorphicLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const handleShow = useCallback(
    (value: boolean) => {
      if (!mounted.current) {
        return
      }
      setShowRequested(value)
      if (value) {
        setRendered(true)
      }
      /**
       * wait for the component to render and calculate position
       * before actually showing
       */
      setTimeout(() => {
        if (!mounted.current) {
          return
        }
        setIsOpen?.(value)
        if (isOpen === undefined) {
          setShow(value)
        }
      }, 10)
    },
    [isOpen, setIsOpen],
  )

  /**
   * Add aria-describedby to activeAnchor when tooltip is active
   */
  useEffect(() => {
    if (!id) return

    function getAriaDescribedBy(element: Element | null) {
      return (
        element
          ?.getAttribute('aria-describedby')
          ?.split(/[\t\n\f\r ]+/)
          .filter(Boolean) || []
      )
    }

    function removeAriaDescribedBy(element: Element | null) {
      const newDescribedBy = getAriaDescribedBy(element).filter((s) => s !== id)
      if (newDescribedBy.length) {
        element?.setAttribute('aria-describedby', newDescribedBy.join(' '))
      } else {
        element?.removeAttribute('aria-describedby')
      }
    }

    if (show) {
      removeAriaDescribedBy(previousActiveAnchor)
      const currentDescribedBy = getAriaDescribedBy(activeAnchor)
      const describedBy = [...new Set([...currentDescribedBy, id])].filter(Boolean).join(' ')
      activeAnchor?.setAttribute('aria-describedby', describedBy)
    } else {
      removeAriaDescribedBy(activeAnchor)
    }

    return () => {
      // cleanup aria-describedby when the tooltip is closed
      removeAriaDescribedBy(activeAnchor)
      removeAriaDescribedBy(previousActiveAnchor)
    }
  }, [activeAnchor, show, id, previousActiveAnchor])

  /**
   * this replicates the effect from `handleShow()`
   * when `isOpen` is changed from outside
   */
  useEffect(() => {
    if (isOpen === undefined) {
      return () => null
    }
    if (isOpen) {
      setRendered(true)
    }
    const timeout = setTimeout(() => {
      setShow(isOpen)
    }, 10)
    return () => {
      clearTimeout(timeout)
    }
  }, [isOpen])

  useEffect(() => {
    if (show === wasShowing.current) {
      return
    }
    wasShowing.current = show
    if (show) {
      afterShow?.()
    }
  }, [afterShow, show])

  const handleTransitionEnd = useTooltipRemoval({
    rendered,
    show,
    // a controlled tooltip shows when `isOpen` says so, whatever was requested
    showRequested: isOpen === undefined ? showRequested : isOpen,
    afterHide,
    onRemove: () => {
      setRendered(false)
      setImperativeOptions(null)
      // a tooltip that is not in the DOM is not under the pointer,
      // even when it left the DOM without a `mouseout`
      hoveringTooltip.current = false
      // and a hide that was waiting for the pointer has nothing left to close
      clearTimeoutRef(tooltipHideDelayTimerRef)
    },
    tooltipRef,
  })

  useEffect(() => {
    clearTimeoutRef(tooltipAutoCloseTimerRef)

    if (!show || !autoClose || autoClose <= 0) {
      return () => {
        clearTimeoutRef(tooltipAutoCloseTimerRef)
      }
    }

    tooltipAutoCloseTimerRef.current = setTimeout(() => {
      handleShow(false)
    }, autoClose)

    return () => {
      clearTimeoutRef(tooltipAutoCloseTimerRef)
    }
  }, [activeAnchor, autoClose, handleShow, show])

  const handleComputedPosition = useCallback((newComputedPosition: IComputedPosition) => {
    if (!mounted.current) {
      return
    }
    setComputedPosition((oldComputedPosition) => {
      if (
        oldComputedPosition.place === newComputedPosition.place &&
        oldComputedPosition.tooltipStyles.left === newComputedPosition.tooltipStyles.left &&
        oldComputedPosition.tooltipStyles.top === newComputedPosition.tooltipStyles.top &&
        oldComputedPosition.tooltipStyles.border === newComputedPosition.tooltipStyles.border &&
        oldComputedPosition.tooltipArrowStyles.left ===
          newComputedPosition.tooltipArrowStyles.left &&
        oldComputedPosition.tooltipArrowStyles.top === newComputedPosition.tooltipArrowStyles.top &&
        oldComputedPosition.tooltipArrowStyles.right ===
          newComputedPosition.tooltipArrowStyles.right &&
        oldComputedPosition.tooltipArrowStyles.bottom ===
          newComputedPosition.tooltipArrowStyles.bottom &&
        oldComputedPosition.tooltipArrowStyles.borderBottom ===
          newComputedPosition.tooltipArrowStyles.borderBottom &&
        oldComputedPosition.tooltipArrowStyles.borderRight ===
          newComputedPosition.tooltipArrowStyles.borderRight
      ) {
        return oldComputedPosition
      }
      return newComputedPosition
    })
  }, [])

  const renderedRef = useRef(rendered)
  renderedRef.current = rendered

  // the anchor an event is waiting to show the tooltip for, null for an imperative open
  const pendingAnchorShowRef = useRef<{
    anchor: Element
    delay: number
    switchAnchor: boolean
  } | null>(null)

  const handleShowTooltipDelayed = useCallback(
    (delay: number, anchorToSwitchTo?: Element) => {
      clearTimeoutRef(tooltipShowDelayTimerRef)

      if (!anchorToSwitchTo && renderedRef.current) {
        // if the tooltip is already rendered, ignore delay
        handleShow(true)
        return
      }

      tooltipShowDelayTimerRef.current = setTimeout(() => {
        // the ref only holds a timer that is still waiting
        tooltipShowDelayTimerRef.current = null
        if (anchorToSwitchTo) {
          setActiveAnchor(anchorToSwitchTo)
        }
        handleShow(true)
      }, delay)
    },
    [handleShow, setActiveAnchor],
  )

  const handleShowAnchorDelayed = useCallback(
    (anchor: Element, delay: number, switchAnchor: boolean) => {
      pendingAnchorShowRef.current = { anchor, delay, switchAnchor }
      handleShowTooltipDelayed(delay, switchAnchor ? anchor : undefined)
    },
    [handleShowTooltipDelayed],
  )

  const handleHideTooltipDelayed = useCallback(
    (delay = delayHide) => {
      if (tooltipHideDelayTimerRef.current) {
        clearTimeout(tooltipHideDelayTimerRef.current)
      }

      tooltipHideDelayTimerRef.current = setTimeout(() => {
        if (hoveringTooltip.current) {
          return
        }
        clearTimeoutRef(tooltipShowDelayTimerRef)
        handleShow(false)
      }, delay)
    },
    [delayHide, handleShow],
  )

  const handleTooltipPosition = useCallback(
    ({ x, y }: IPosition) => {
      virtualElementRef.current.getBoundingClientRect = () => ({
        x,
        y,
        width: 0,
        height: 0,
        top: y,
        left: x,
        right: x,
        bottom: y,
      })
      computeTooltipPosition({
        place: imperativeOptions?.place ?? place,
        offset,
        elementReference: virtualElementRef.current as unknown as Element,
        tooltipReference: tooltipRef.current,
        tooltipArrowReference: tooltipArrowRef.current,
        strategy: positionStrategy,
        middlewares,
        border,
        arrowSize,
      }).then((computedStylesData) => {
        handleComputedPosition(computedStylesData)
      })
    },
    [
      imperativeOptions?.place,
      place,
      offset,
      positionStrategy,
      middlewares,
      border,
      arrowSize,
      handleComputedPosition,
    ],
  )

  const updateTooltipPosition = useCallback(() => {
    const actualPosition = imperativeOptions?.position ?? position
    if (actualPosition) {
      // if `position` is set, override regular and `float` positioning
      handleTooltipPosition(actualPosition)
      return
    }

    if (float) {
      if (lastFloatPosition.current) {
        /*
          Without this, changes to `content`, `place`, `offset`, ..., will only
          trigger a position calculation after a `mousemove` event.

          To see why this matters, comment this line, run `yarn dev` and click the
          "Hover me!" anchor.
        */
        handleTooltipPosition(lastFloatPosition.current)
      }
      // if `float` is set, override regular positioning
      return
    }

    if (!activeAnchor?.isConnected) {
      return
    }

    computeTooltipPosition({
      place: imperativeOptions?.place ?? place,
      offset,
      elementReference: activeAnchor,
      tooltipReference: tooltipRef.current,
      tooltipArrowReference: tooltipArrowRef.current,
      strategy: positionStrategy,
      middlewares,
      border,
      arrowSize,
    }).then((computedStylesData) => {
      if (!mounted.current) {
        // invalidate computed positions after remount
        return
      }
      handleComputedPosition(computedStylesData)
    })
  }, [
    imperativeOptions?.position,
    imperativeOptions?.place,
    position,
    float,
    activeAnchor,
    place,
    offset,
    positionStrategy,
    middlewares,
    border,
    handleTooltipPosition,
    handleComputedPosition,
    arrowSize,
  ])

  const handleActiveAnchorRemoved = useCallback(() => {
    // the tooltip leaves the DOM here too, so it is no longer under the pointer
    hoveringTooltip.current = false
    setRendered(false)
    handleShow(false)
    setActiveAnchor(null)
    clearTimeoutRef(tooltipShowDelayTimerRef)
    clearTimeoutRef(tooltipHideDelayTimerRef)
    clearTimeoutRef(tooltipAutoCloseTimerRef)
  }, [handleShow, setActiveAnchor])

  const shouldTrackAnchors =
    rendered ||
    defaultIsOpen ||
    Boolean(isOpen) ||
    Boolean(activeAnchor) ||
    Boolean(imperativeOptions?.anchorSelect)

  const { anchorElements, selector: anchorSelector } = useTooltipAnchors({
    id,
    anchorSelect,
    imperativeAnchorSelect: imperativeOptions?.anchorSelect,
    activeAnchor,
    disableTooltip,
    onActiveAnchorRemoved: handleActiveAnchorRemoved,
    trackAnchors: shouldTrackAnchors,
  })

  useTooltipEvents({
    activeAnchor,
    anchorElements,
    anchorSelector,
    clickable,
    closeEvents,
    delayHide,
    disableTooltip,
    float,
    globalCloseEvents,
    handleHideTooltipDelayed,
    handleShow,
    handleShowAnchorDelayed,
    getAnchorDelayShow: (anchor) => getAnchorDelayShow(anchor, defaultDelayShow),
    handleTooltipPosition,
    hoveringTooltip,
    imperativeModeOnly,
    lastFloatPosition,
    openEvents,
    openOnClick,
    rendered,
    setActiveAnchor,
    show,
    tooltipHideDelayTimerRef,
    tooltipRef,
    tooltipShowDelayTimerRef,
    updateTooltipPosition,
  })

  const updateTooltipPositionRef = useRef(updateTooltipPosition)
  updateTooltipPositionRef.current = updateTooltipPosition

  useEffect(() => {
    if (!rendered) {
      return
    }
    updateTooltipPosition()
  }, [rendered, updateTooltipPosition])

  useEffect(() => {
    if (!rendered || !contentWrapperRef?.current) {
      return () => null
    }

    let timeoutId: NodeJS.Timeout | null = null
    const contentObserver = new ResizeObserver(() => {
      // Clear any existing timeout to prevent memory leaks
      if (timeoutId) {
        clearTimeout(timeoutId)
      }
      timeoutId = setTimeout(() => {
        if (mounted.current) {
          updateTooltipPositionRef.current()
        }
        timeoutId = null
      }, 0)
    })
    contentObserver.observe(contentWrapperRef.current)

    return () => {
      contentObserver.disconnect()
      if (timeoutId) {
        clearTimeout(timeoutId)
      }
    }
  }, [content, contentWrapperRef, rendered])

  const shouldResolveActiveAnchor =
    defaultIsOpen ||
    Boolean(isOpen) ||
    (showRequested &&
      imperativeOptions !== null &&
      !imperativeOptions.position &&
      !position &&
      !activeAnchor)

  useEffect(() => {
    if (!shouldResolveActiveAnchor) {
      return
    }

    const activeAnchorMatchesImperativeSelector = (() => {
      if (!activeAnchor || !imperativeOptions?.anchorSelect) {
        return false
      }

      try {
        return activeAnchor.matches(imperativeOptions.anchorSelect)
      } catch {
        return false
      }
    })()

    if (!activeAnchor || !anchorElements.includes(activeAnchor)) {
      /**
       * if there is no active anchor,
       * or if the current active anchor is not amongst the allowed ones,
       * reset it
       */
      if (activeAnchorMatchesImperativeSelector) {
        return
      }
      setActiveAnchor(anchorElements[0] ?? null)
    }
  }, [
    activeAnchor,
    anchorElements,
    imperativeOptions?.anchorSelect,
    rendered,
    setActiveAnchor,
    shouldResolveActiveAnchor,
  ])

  useEffect(() => {
    if (defaultIsOpen) {
      handleShow(true)
    }
    return () => {
      clearTimeoutRef(tooltipShowDelayTimerRef)
      clearTimeoutRef(tooltipHideDelayTimerRef)
      clearTimeoutRef(tooltipAutoCloseTimerRef)
    }
  }, [defaultIsOpen, handleShow])

  useEffect(() => {
    const pending = pendingAnchorShowRef.current
    if (!tooltipShowDelayTimerRef.current || !pending) {
      return
    }
    /**
     * if the delay changes while the tooltip is waiting to show,
     * reset the timer with the new delay
     */
    const delay = getAnchorDelayShow(pending.anchor, defaultDelayShow)
    if (delay !== pending.delay) {
      handleShowAnchorDelayed(pending.anchor, delay, pending.switchAnchor)
    }
  }, [delayShow, defaultDelayShow, handleShowAnchorDelayed])

  const actualContent = imperativeOptions?.content ?? content
  const hasContent = actualContent !== null && actualContent !== undefined
  const canShow = show && computedPosition.tooltipStyles.left !== undefined

  const tooltipStyle = useMemo(
    () => ({
      ...externalStyles,
      ...computedPosition.tooltipStyles,
      opacity: opacity !== undefined && canShow ? opacity : undefined,
    }),
    [externalStyles, computedPosition.tooltipStyles, opacity, canShow],
  )

  const arrowBackground = useMemo(
    () =>
      arrowColor
        ? `linear-gradient(to right bottom, transparent 50%, ${arrowColor} 50%)`
        : undefined,
    [arrowColor],
  )

  const arrowStyle = useMemo(
    () => ({
      ...computedPosition.tooltipArrowStyles,
      background: arrowBackground,
      '--rt-arrow-size': `${arrowSize}px`,
    }),
    [computedPosition.tooltipArrowStyles, arrowBackground, arrowSize],
  )

  useImperativeHandle(forwardRef, () => ({
    open: (options) => {
      let imperativeAnchor: Element | null = null
      if (options?.anchorSelect) {
        try {
          imperativeAnchor = document.querySelector(options.anchorSelect)
        } catch {
          if (!process.env.NODE_ENV || process.env.NODE_ENV !== 'production') {
            console.warn(`[react-tooltip] "${options.anchorSelect}" is not a valid CSS selector`)
          }
          return
        }
        if (!imperativeAnchor) {
          return
        }
      }
      clearTimeoutRef(tooltipHideDelayTimerRef)
      if (imperativeAnchor) {
        setActiveAnchor(imperativeAnchor)
      }
      setImperativeOptions(options ?? {})
      if (options?.delay) {
        pendingAnchorShowRef.current = null
        handleShowTooltipDelayed(options.delay)
      } else {
        clearTimeoutRef(tooltipShowDelayTimerRef)
        handleShow(true)
      }
    },
    close: (options) => {
      if (options?.delay) {
        handleHideTooltipDelayed(options.delay)
      } else {
        clearTimeoutRef(tooltipShowDelayTimerRef)
        handleShow(false)
      }
    },
    activeAnchor,
    place: computedPosition.place,
    isOpen: Boolean(rendered && !hidden && hasContent && canShow),
  }))

  useEffect(() => {
    return () => {
      // Final cleanup to ensure no memory leaks
      clearTimeoutRef(tooltipShowDelayTimerRef)
      clearTimeoutRef(tooltipHideDelayTimerRef)
      clearTimeoutRef(tooltipAutoCloseTimerRef)
    }
  }, [])

  const tooltipNode =
    rendered && !hidden && hasContent ? (
      <WrapperElement
        id={id}
        role={role}
        className={clsx(
          'react-tooltip',
          coreStyles['tooltip'],
          styles['tooltip'],
          styles[variant],
          className,
          `react-tooltip__place-${computedPosition.place}`,
          coreStyles[canShow ? 'show' : 'closing'],
          canShow ? 'react-tooltip__show' : 'react-tooltip__closing',
          positionStrategy === 'fixed' && coreStyles['fixed'],
          clickable && coreStyles['clickable'],
        )}
        onTransitionEnd={handleTransitionEnd}
        style={tooltipStyle}
        ref={tooltipRef}
      >
        <WrapperElement
          className={clsx(
            'react-tooltip-content-wrapper',
            coreStyles['content'],
            styles['content'],
          )}
        >
          {actualContent}
        </WrapperElement>
        <WrapperElement
          className={clsx(
            'react-tooltip-arrow',
            coreStyles['arrow'],
            styles['arrow'],
            classNameArrow,
            noArrow && coreStyles['noArrow'],
          )}
          style={arrowStyle}
          ref={tooltipArrowRef}
        />
      </WrapperElement>
    ) : null

  if (!tooltipNode) {
    return null
  }

  if (portalRoot) {
    return createPortal(tooltipNode, portalRoot)
  }

  return tooltipNode
}

export default memo(Tooltip)

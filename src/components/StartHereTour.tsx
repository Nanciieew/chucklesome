'use client'

import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { checkAuth } from '@/utils/auth'
import { Button } from '@/components/ui/button'

export const START_HERE_EVENT = 'start-here:open'
const STORAGE_PREFIX = 'start-here.v1.done:'

type Step = {
  title: string
  body: string
  /** data-tour value of the element to point at; omitted for a centered card. */
  target?: string
}

export const START_HERE_STEPS: Step[] = [
  {
    title: 'Start here',
    body: 'Welcome to Crack’d Admin. This short tour shows where to click for the four things you will do most. It takes under a minute.',
  },
  {
    title: 'Create a quick study',
    body: 'Click Quick Study in the sidebar. Add captions with their images (one by one or by JSON import) and click Next. Review the captions, then click Release Study to get a shareable link.',
    target: 'nav-study-quick',
  },
  {
    title: 'Browse images',
    body: 'Click All Images to browse every image. Use the filters and search at the top, and click any image to see its details and captions.',
    target: 'nav-images',
  },
  {
    title: 'Edit a caption',
    body: 'Click Caption Management, then click a caption to open it. On the caption page, click Edit caption, change the text, and click Save.',
    target: 'nav-captions',
  },
  {
    title: 'Manage users',
    body: 'Click Users to search accounts and change roles and permissions. For many people at once, use Bulk Permissions under Others.',
    target: 'nav-users',
  },
]

type Rect = { top: number; left: number; width: number; height: number }

function findTarget(target?: string): Rect | null {
  if (!target) return null
  const element = document.querySelector<HTMLElement>(
    `[data-tour="${target}"]`
  )
  if (!element) return null
  const rect = element.getBoundingClientRect()
  if (!rect.width || !rect.height) return null
  return {
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
  }
}

/** A first-login walkthrough that points at the sidebar links for common tasks. */
export default function StartHereTour() {
  const [storageKey, setStorageKey] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)

  // Show automatically once per signed-in user on this browser.
  useEffect(() => {
    let alive = true
    checkAuth()
      .then(({ user }) => {
        if (!alive || !user) return
        const key = `${STORAGE_PREFIX}${user.id}`
        setStorageKey(key)
        let done = false
        try {
          done = localStorage.getItem(key) === 'true'
        } catch {
          /* Without storage the tour can still be opened manually. */
        }
        if (!done) {
          setIndex(0)
          setOpen(true)
        }
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  // Allow reopening from the header's "Start here" button.
  useEffect(() => {
    const reopen = () => {
      setIndex(0)
      setOpen(true)
    }
    window.addEventListener(START_HERE_EVENT, reopen)
    return () => window.removeEventListener(START_HERE_EVENT, reopen)
  }, [])

  const step = START_HERE_STEPS[index]
  const isLast = index === START_HERE_STEPS.length - 1

  useLayoutEffect(() => {
    if (!open) return
    const update = () => setRect(findTarget(step.target))
    update()
    if (step.target) {
      // Expand the sidebar if it is collapsed so the label being described is visible.
      if (localStorage.getItem('sidebar.collapsed') === 'true')
        window.dispatchEvent(
          new CustomEvent('sidebar:state', { detail: { collapsed: false } })
        )
      document
        .querySelector(`[data-tour="${step.target}"]`)
        ?.scrollIntoView({ block: 'nearest' })
      // The sidebar animates its width; measure again once it settles.
      const timer = window.setTimeout(update, 250)
      window.addEventListener('resize', update)
      window.addEventListener('scroll', update, true)
      return () => {
        window.clearTimeout(timer)
        window.removeEventListener('resize', update)
        window.removeEventListener('scroll', update, true)
      }
    }
  }, [open, step])

  const finish = useCallback(() => {
    setOpen(false)
    if (!storageKey) return
    try {
      localStorage.setItem(storageKey, 'true')
    } catch {
      /* Optional preference. */
    }
  }, [storageKey])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, finish])

  if (!open || typeof document === 'undefined') return null

  const padding = 6
  const cardWidth = 340
  const cardStyle: React.CSSProperties = rect
    ? {
        top: Math.max(
          72,
          Math.min(rect.top - 12, window.innerHeight - 260)
        ),
        left: Math.min(
          rect.left + rect.width + 20,
          window.innerWidth - cardWidth - 16
        ),
        width: cardWidth,
      }
    : {
        top: '50%',
        left: '50%',
        width: cardWidth,
        transform: 'translate(-50%, -50%)',
      }

  return createPortal(
    <div
      className="fixed inset-0 z-[60]"
      style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
    >
      {rect ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-xl ring-2 ring-primary transition-all duration-300 ease-out"
          style={{
            top: rect.top - padding,
            left: rect.left - padding,
            width: rect.width + padding * 2,
            height: rect.height + padding * 2,
            boxShadow: '0 0 0 9999px rgba(15, 15, 20, 0.45)',
          }}
        />
      ) : (
        <div aria-hidden="true" className="fixed inset-0 bg-black/45" />
      )}

      <div
        key={index}
        role="dialog"
        aria-modal="true"
        aria-labelledby="start-here-title"
        aria-describedby="start-here-body"
        className="fixed rounded-2xl border bg-background p-5 text-foreground shadow-2xl animate-in fade-in-0 zoom-in-95 duration-200"
        style={cardStyle}
      >
        <p className="text-xs font-semibold text-primary">
          Start here · {index + 1} of {START_HERE_STEPS.length}
        </p>
        <h2 id="start-here-title" className="mt-1 text-lg font-semibold">
          {step.title}
        </h2>
        <p
          id="start-here-body"
          className="mt-2 text-sm leading-relaxed text-muted-foreground"
        >
          {step.body}
        </p>
        <div className="mt-4 flex items-center gap-1.5" aria-hidden="true">
          {START_HERE_STEPS.map((_, dot) => (
            <span
              key={dot}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                dot === index ? 'w-5 bg-primary' : 'w-1.5 bg-muted-foreground/30'
              }`}
            />
          ))}
        </div>
        <div className="mt-5 flex items-center justify-between gap-2">
          {isLast ? (
            <span />
          ) : (
            <Button variant="ghost" size="sm" onClick={finish}>
              Skip
            </Button>
          )}
          {isLast ? (
            <Button size="sm" onClick={finish} autoFocus>
              Start now
            </Button>
          ) : (
            <Button size="sm" onClick={() => setIndex(index + 1)} autoFocus>
              Next
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}

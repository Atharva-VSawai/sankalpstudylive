"use client"

import { useEffect, type ReactNode, useRef } from "react"
import { inView, motion, useReducedMotion, useScroll } from "framer-motion"

// Keep the route mounted so a transition never resets form or timer state.
export function PageMotion({ path, children, workspace }: { workspace?: boolean; path: string; children: ReactNode }) {
  const main = useRef<HTMLElement>(null)
  const reduced = useReducedMotion()
  const { scrollYProgress } = useScroll()

  useEffect(() => {
    const root = main.current
    if (!root || reduced || !window.IntersectionObserver || !root.animate) return
    const animations = new Set<Animation>()
    function enter(element: Element, distance: number, delay = 0) {
      const effect = element.animate([
        { opacity: .45, translate: `0 ${distance}px` },
        { opacity: 1, translate: "0 0" },
      ], { duration: 460, delay, easing: "cubic-bezier(.2,.75,.25,1)", fill: "backwards" })
      animations.add(effect)
      effect.onfinish = () => animations.delete(effect)
    }

    if (workspace) {
      const animation = root.animate([
        { opacity: .72, transform: "translateY(5px)" },
        { opacity: 1, transform: "translateY(0)" },
      ], { duration: 200, easing: "cubic-bezier(.2,.75,.25,1)" })
      return () => animation.cancel()
    }
    if (path !== "/") {
      const title = root.querySelector("h1")
      if (title) enter(title, 8)
    }
    // Content stays visible if observers or animations are unavailable.
    const blocks = root.querySelectorAll<HTMLElement>(
      ".landing > section:not(:first-child), .pricing-grid"
    )
    const stop = inView(Array.from(blocks), block => {
      const items = block.matches(".grid") ? block.children : block.querySelectorAll("h2, .grid > *")
      if (!items.length) enter(block, 14)
      else Array.from(items).slice(0, 12).forEach((item, i) => enter(item, 16, Math.min(i, 4) * 55))
    }, { margin: "0px 0px -5% 0px" })
    return () => {
      stop()
      animations.forEach(effect => effect.cancel())
    }
  }, [path, reduced, workspace])

  return <>
    {!workspace && !reduced && <motion.div aria-hidden className="pointer-events-none fixed top-0 inset-x-0 z-50 h-[3px] origin-left bg-gradient-to-r from-indigo-500 via-violet-400 to-orange-300" style={{ scaleX: scrollYProgress }} />}
    <main ref={main} className="flex-1 min-w-0">{children}</main>
  </>
}

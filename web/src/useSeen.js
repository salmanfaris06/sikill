import { useEffect, useRef, useState } from 'react'

/** Reports the first time an element scrolls into view, then stops watching. */
export function useSeen(threshold = 0.4) {
  const target = useRef(null)
  const [seen, setSeen] = useState(false)

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      // A reload can restore the scroll position below the element. Count that as seen.
      const above = entry.boundingClientRect.bottom < 0
      if (!entry.isIntersecting && !above) return
      setSeen(true)
      observer.disconnect()
    }, { threshold })
    observer.observe(target.current)
    return () => observer.disconnect()
  }, [threshold])

  return [target, seen]
}

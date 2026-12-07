import { useEffect, useState } from 'react'

export const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

// [ref, seen]: seen turns true just before the element scrolls into view, so nothing sits blank on screen, and stays
// true. `ref` is a callback ref, so it works for an element that mounts later.
export function useInView() {
  const [node, setNode] = useState(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!node || seen) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { rootMargin: '0px 0px 10% 0px' })
    io.observe(node)
    return () => io.disconnect()
  }, [node, seen])
  return [setNode, seen]
}

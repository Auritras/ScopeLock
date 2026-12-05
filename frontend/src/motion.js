import { useEffect, useState } from 'react'

export const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

// [ref, seen]: seen turns true once the element has scrolled into view (and stays true). `ref` is a callback ref,
// so it works for an element that mounts later.
export function useInView(threshold = 0.2) {
  const [node, setNode] = useState(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!node || seen) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { threshold })
    io.observe(node)
    return () => io.disconnect()
  }, [node, seen, threshold])
  return [setNode, seen]
}

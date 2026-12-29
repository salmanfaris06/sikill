import { useEffect, useRef, useState } from 'react'
import foot from './foot.webp'
import { useSeen } from './useSeen.js'

/** The foot waits for its image and for the reader, so nobody misses the landing. */
export default function Foot({ className, ...image }) {
  const [frame, seen] = useSeen()
  const [settled, setSettled] = useState(false)
  const drawing = useRef(null)
  const settle = () => setSettled(true)
  // In the prerendered page the image can finish before React listens for it.
  useEffect(() => { if (drawing.current.complete) settle() }, [])
  return <div ref={frame} className={`foot ${className}`} data-landed={seen && settled} aria-hidden="true">
    <img ref={drawing} src={foot} width="1000" height="3464" alt="" onLoad={settle} onError={settle} {...image} />
    <span className="ground" />
  </div>
}

import { useState } from 'react'
import foot from './foot.webp'
import Header from './Header.jsx'
import { repo } from './links.js'

// Relative to the <base> in 404.html, not to the address that failed.
const home = './'
const still = matchMedia('(prefers-reduced-motion: reduce)').matches

function readAddress() {
  try { return decodeURIComponent(location.pathname) } catch { return location.pathname }
}

/** A long address loses its middle. The ends are what people recognize. */
function shorten(address) {
  return address.length > 64 ? `${address.slice(0, 38)}…${address.slice(-22)}` : address
}

// Bowlby One outlines at 1000 units per em. As paths they stand on the ground in every browser.
function Four() {
  return <svg className="digit four" viewBox="0 -744 718 744">
    <path d="M683-302 694-302Q703-302 706-299 709-295 710-285L708-283 711-160Q711-108 704-108H676L665-107H623Q625-62 625-6 625 14 615 15 549 14 516 14H498Q405 14 356 17L355 17 344 1 345-86V-104Q345-125 308-125 271-125 234-109L94-108 36-106Q7-106-1-119-1-228 1-295 29-364 61-421 94-478 146-557V-556Q153-566 159-577 235-695 259-734 264-739 289-739 313-739 318-739L362-741Q459-744 524-744H615L623-742V-718L620-436 620-389V-377L619-350Q619-302 651-302ZM380-347 381-413Q381-577 348-579 336-573 331-565L306-521Q301-511 288-487 274-463 267-450L240-402Q211-353 188-310L194-296V-284L205-273H221L357-275Q378-285 380-302V-312L380-323Z" />
  </svg>
}

function Zero() {
  return <svg className="digit zero" viewBox="13 -744 690 744">
    <path d="M285-540Q265-481 265-376 265-275 271-247 282-186 301-159 320-132 355-132 410-132 432-188 450-237 450-335V-344Q452-374 452-416 452-457 451-472 450-488 447-509 445-529 439-545 433-561 424-575 415-589 400-596 385-604 365-604 345-604 329-595 313-587 302-574 292-562 285-540ZM668-170Q613-22 455 17 406 29 348 29 290 29 240 14 147-13 94-82 41-152 24-246 20-267 15-331L13-363Q13-593 154-695 237-755 360-767H367Q535-767 619-662 703-557 703-355 703-261 668-170Z" />
  </svg>
}

/** The foot waits for its image, then flattens the zero. Press it to do that again. */
function Stomp() {
  const [settled, setSettled] = useState(false)
  const [again, setAgain] = useState(0)
  const settle = () => setSettled(true)
  return <button type="button" className="stomper" disabled={still} aria-label={still ? '404' : '404. Stomp on the zero again'}
    onClick={() => setAgain(again + 1)}>
    {/* A new key restarts the one-shot. The button stays mounted and keeps focus. */}
    <span key={again} className="digits" data-landed={settled} data-again={again > 0}>
      <Four />
      <span className="under">
        <Zero />
        <img src={foot} width="1000" height="3464" alt="" fetchPriority="high" onLoad={settle} onError={settle} />
      </span>
      <Four />
    </span>
  </button>
}

export default function NotFound() {
  const address = readAddress()
  const report = `${repo}/issues/new?title=${encodeURIComponent(`Broken link: ${address.slice(0, 200)}`)}`
  return <div className="lost">
    <a className="skip" href={`${location.pathname}${location.search}#main`}>Skip to content</a>
    <Header home={home} />
    <main id="main" tabIndex={-1}>
      <div className="wrap lost-text">
        <h1>That page got stepped on</h1>
        <p>Nothing is left at <strong title={address}>{shorten(address)}</strong>.</p>
        <div className="ways-out">
          <a className="btn" href={home}>Back to the homepage</a>
          <a href={report}>Report a broken link</a>
        </div>
      </div>
      <div className="wrap digits-wrap"><Stomp /></div>
    </main>
  </div>
}

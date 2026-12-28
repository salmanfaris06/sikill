import bowlbyLicense from '@fontsource/bowlby-one/LICENSE?url&inline'
import karlaLicense from '@fontsource-variable/karla/LICENSE?url&inline'
import { docs, repo } from './links.js'
import { useSeen } from './useSeen.js'

// Bowlby One outlines at 1000 units per em, baseline at 0. As paths they get round joins and need no font metrics.
const outlines = {
  S: 'M30-202 289-206Q298-206 305-189 312-173 318-163 333-140 368-140 403-140 424-156 446-172 446-198 446-224 433-234 419-243 404-252 388-261 358-266 327-271 324-272H325L297-279Q271-284 252-290 136-321 84-369 32-416 32-496 32-554 53-601 75-647 109-676 209-761 386-761 526-761 606-710H605Q657-673 676-637 695-601 700-548L687-536Q559-531 459-531 430-531 424-548 421-556 418-563 412-581 375-581H373Q344-581 323-567 303-554 302-541 302-528 308-520 313-512 320-507 326-502 339-497 353-492 359-490 366-488 380-484L397-480Q407-477 457-465 506-454 540-443 644-408 681-356 719-303 719-233 719-47 497 8 433 24 359 31 270 31 182 4 94-22 64-82 44-110 37-135 30-159 26-202 27-202 30-202Z',
  i: 'M332-771 333-637H32Q32-684 31-704L30-770ZM334-155 334-150 335-77Q335-57 333-29 331-1 330 0L321 0H143L123 2Q46 2 30 0V-3L29-12V-34Q29-130 32-194L38-570V-584L76-585 84-584H98L110-584 117-584H152L159-585 326-583Q328-583 329-583 330-583 330-581L330-534Q331-488 332-410 333-332 333-300L333-239V-213L334-187V-172Q334-171 334-170Z',
  k: 'M667-585 677-584H714Q717-584 723-585 729-585 732-585 728-562 704-524 695-514 688-500V-501Q664-463 595-344 630-268 658-210 687-152 702-120L761 0H425L392-100Q371-160 341-257L323-215V0Q275 1 172 1 68 1 10 0V-766H165L320-767Q320-708 322-554 323-401 323-339L341-394Q359-450 406-585Z',
  l: 'M30-767 154-767Q211-767 330-766V0H31Z',
}
// Letter, offset, advance width
const letters = [['S', 0, 725], ['i', 725, 373], ['k', 1098, 797], ['i', 1895, 373], ['l', 2268, 376], ['l', 2644, 376]]

function Name() {
  const [name, seen] = useSeen()
  return <a className="name" ref={name} data-seen={seen} href="#home" aria-label="Sikill home">
    <svg viewBox="26 -770 2948 770" aria-hidden="true">
      {letters.map(([letter, x, width], i) => <g key={x} transform={`translate(${x})`} style={{ '--letter': i }}>
        {/* Holds the hover while the letter lifts away from the pointer. */}
        <rect width={width} height="770" y="-770" fill="none" pointerEvents="all" />
        <path d={outlines[letter]} />
      </g>)}
    </svg>
  </a>
}

export default function Footer() {
  return <footer className="end">
    <div className="wrap">
      <p>“Sikil” is Javanese for foot.</p>
      <nav aria-label="Project">
        <a href={`${repo}#screenshots`}>Terminal screenshots</a><a href={`${repo}#supported-agents`}>66 supported clients</a>
        <a href={`${docs}/metrics.md`}>Counting rules</a><a href={`${repo}#privacy`}>Privacy</a>
        <a href={`${repo}/releases`}>Releases</a><a href={`${repo}/issues`}>Issues</a>
      </nav>
      <nav aria-label="Licenses">
        <a href={`${repo}/blob/main/LICENSE`}>MIT License</a>
        <a href={bowlbyLicense} download="Bowlby-One-OFL.txt">Bowlby One font license</a>
        <a href={karlaLicense} download="Karla-OFL.txt">Karla font license</a>
      </nav>
      <Name />
    </div>
  </footer>
}

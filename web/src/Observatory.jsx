// Build the fixed scenery once. A shared halftone mask ties the dish to the landscape.
function scenery() {
  let seed = 372
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const stars = Array.from({ length: 180 }, () => {
    const x = Math.floor(random() * 760)
    const y = Math.floor(random() * 395)
    const size = random() < .14 ? 2.4 : 1.3
    return <rect key={`${x}:${y}`} x={x} y={y} width={size} height={size} opacity={.22 + random() * .65} />
  })
  const trees = Array.from({ length: 125 }, (_, i) => {
    const x = i * 6 + Math.round(random() * 9)
    const y = Math.round(445 + Math.sin(x / 86) * 15 + Math.cos(x / 31) * 7 - Math.max(0, x - 580) * .23)
    const height = Math.round((16 + random() * 46) * (x > 600 ? 1.5 : 1))
    return <use key={`${x}:${height}`} href="#pine" transform={`translate(${x} ${y}) scale(${height / 100})`} />
  })
  function ridge(base, amplitude) {
    let path = 'M0 484'
    for (let x = 0; x <= 760; x += 4) {
      const height = Math.sin(x / 60) + .54 * Math.sin(x / 27) + .26 * Math.cos(x / 12) + .22 * random()
      path += `L${x} ${Math.round(base - amplitude * height)}`
    }
    return path + 'V484Z'
  }
  const back = ridge(368, 24)
  const front = ridge(421, 26)
  const foreground = Array.from({ length: 24 }, (_, i) => {
    const x = 154 + i * 23
    return <use key={x} href="#pine" transform={`translate(${x} ${477 + Math.round(random() * 25)}) scale(${.12 + random() * .56})`} />
  })
  return { stars, trees, back, front, foreground }
}

const scene = scenery()
const ribs = Array.from({ length: 17 }, (_, i) => -192 + i * 24)
const rings = Array.from({ length: 12 }, (_, i) => ({ rx: 17 * i + 1, ry: 5 * i + 1 }))
const wires = Array.from({ length: 16 }, (_, i) => i * Math.PI / 8)

function Dish() {
  return <g transform="translate(406 198) rotate(-29)">
    <path d="M-207 0C-171 144 171 144 207 0Z" fill="url(#bowl)" />
    <g stroke="#102c6a" strokeWidth="3.6" fill="none">
      {ribs.map(x => <path key={x} d={`M${x} 0 Q${x * .85} 76 ${x * .32} 96`} />)}
    </g>
    <path d="M-197 24C-109 115 112 115 197 24M-178 49C-75 120 75 120 178 49" stroke="#0b2253" strokeWidth="3" />
    <ellipse rx="208" ry="63" fill="url(#rim)" stroke="#9edbff" strokeWidth="5" />
    <g stroke="#83c1ff" strokeWidth="1.8" opacity=".65">
      {rings.map(({ rx, ry }) => <ellipse key={rx} rx={rx} ry={ry} />)}
      {wires.map(angle => <path key={angle} d={`M0 0L${202 * Math.cos(angle)} ${60 * Math.sin(angle)}`} />)}
    </g>
    <path d="M-201 10Q-175 43-140 48Q-30 78 68 58Q-35 72-118 52Z" fill="#d5f6ff" />
    <ellipse rx="32" ry="11" fill="#0a214d" stroke="#82baff" strokeWidth="4" />
    <path d="M-153 40L0-139 150 41M0-136V-3M-78-56L0-140 83-55" stroke="#b6e2ff" strokeWidth="5" />
    <path d="M-145 42L0-130 143 42M-38-76H37" stroke="#4381dc" strokeWidth="3" />
    <path fill="#81c5ff" d="M-11-157H11V-127H-11Z" /><path fill="#3171dc" d="M-15-153H15V-143H-15Z" />
  </g>
}

export default function Observatory() {
  return <svg className="sky" aria-hidden="true" viewBox="0 0 760 484" fill="none">
    <defs>
      <pattern id="screen" patternUnits="userSpaceOnUse" width="3.4" height="3.4"><circle cx="1.7" cy="1.7" r="1.36" fill="white" /></pattern>
      <mask id="dots" maskUnits="userSpaceOnUse" x="0" y="0" width="760" height="484"><path fill="url(#screen)" d="M0 0H760V484H0z" /></mask>
      <linearGradient id="edges"><stop stopColor="black" /><stop offset=".16" stopColor="white" /><stop offset=".88" stopColor="white" /><stop offset="1" stopColor="black" /></linearGradient>
      <mask id="vignette"><path d="M0 0H760V484H0z" fill="url(#edges)" /></mask>
      <linearGradient id="bowl" x2=".86" y2=".48"><stop stopColor="#539aff" /><stop offset=".3" stopColor="#183e93" /><stop offset=".58" stopColor="#2864c6" /><stop offset=".82" stopColor="#83d6ff" /><stop offset="1" stopColor="#d4f6ff" /></linearGradient>
      <linearGradient id="rim" x2=".25" y2="1"><stop stopColor="#131f40" /><stop offset=".5" stopColor="#1d4cb7" /><stop offset="1" stopColor="#84ceff" /></linearGradient>
      <linearGradient id="mount" x2="1" y2="0"><stop stopColor="#a4dbff" /><stop offset=".18" stopColor="#3c7de3" /><stop offset=".65" stopColor="#1a439b" /><stop offset="1" stopColor="#081531" /></linearGradient>
      <linearGradient id="hills" x2="0" y2="1"><stop stopColor="#477ce8" /><stop offset="1" stopColor="#0a1a3a" /></linearGradient>
      <radialGradient id="planet" cx=".24" cy=".32" r=".74"><stop stopColor="#c0edff" /><stop offset=".46" stopColor="#5193ff" /><stop offset=".86" stopColor="#193f8a" /><stop offset="1" stopColor="#0b204e" /></radialGradient>
      <path id="pine" d="M0-100l10 33-6-2 10 23-6-2 11 22-8-3 13 24-21-6V3h-6v-14l-21 6 13-24-8 3 11-22-6 2 10-23-6 2z" />
      <path id="flare" d="M0-12L1.8-2 11 0 1.8 2 0 12-1.8 2-11 0-1.8-2Z" />
    </defs>
    <g mask="url(#vignette)">
      <g fill="#78afff">{scene.stars}</g>
      <g stroke="#326edb" strokeWidth="1.6" strokeLinecap="round" strokeDasharray=".1 6.4">
        <path d="M52 353Q247 62 720 44" /><path d="M147-40Q196 208 726 302" />
        <path d="M494-54C832 131 682 424 182 421" opacity=".52" />
      </g>
      <g fill="#91c9ff">
        <use href="#flare" transform="translate(196 116) scale(1.05)" /><use href="#flare" transform="translate(280 66) scale(.56)" />
        <use href="#flare" transform="translate(584 69) scale(.54)" /><use href="#flare" transform="translate(634 257) scale(.86)" />
        <use href="#flare" transform="translate(121 268) scale(.6)" /><use href="#flare" transform="translate(520 118) scale(.46)" />
        <circle cx="255" cy="159" r="3" /><circle cx="496" cy="78" r="3" />
      </g>
      <circle cx="630" cy="121" r="44" fill="url(#planet)" mask="url(#dots)" />
      <g transform="translate(630 121) rotate(-20)">
        <path d="M-41-15C-118-8-100 11 2 12S112-8 42-15" stroke="#538ee9" strokeWidth="2" strokeDasharray="1.6 2.4" />
        <path d="M-77 2Q-29 26 78 4" stroke="#88bfff" strokeDasharray="1 3" />
      </g>
      <g mask="url(#dots)">
        <path d="M1 410L78 353 97 356 155 310 188 334 207 324 263 361 348 314 420 356 501 309 541 314 614 275 637 284 662 268 760 320V484H1Z" fill="#132c64" />
        <path d="M33 409L144 334 158 338 194 298 231 324 280 270 304 295 321 287 350 333 480 364 555 296 572 309 610 280 665 326 715 262 760 281V484H33Z" fill="url(#hills)" />
        <path fill="#73b1ff" d="M148 348L194 298 180 331 176 318ZM225 333L280 270 266 310 262 295ZM280 270L302 296 295 300ZM505 349L555 296 534 330 537 320ZM557 334L610 280 596 312 591 302ZM610 280L650 315 628 304Z" />
        <path d={scene.back} fill="#193d80" /><path d={scene.front} fill="#285bad" />
        <g fill="#0b2048">{scene.trees}</g>
        <path d="M0 462L110 439 176 448 229 427 331 437 424 423 516 431 601 404 651 417 760 370V484H0Z" fill="#102c62" />
        <path d="M358 433L392 384H514L552 433Z" fill="#0e1b3b" />
        <path d="M406 390L429 283H490L513 390Z" fill="url(#mount)" />
        <path d="M449 306L431 388H411L428 306ZM482 305L506 388H495L471 305Z" fill="#173577" />
        <path d="M407 391H518V407H407ZM384 406H537V423H384Z" fill="url(#mount)" />
        <path d="M385 406H535M411 390H519M392 417H503" stroke="#75c0ff" strokeWidth="3" />
        <path d="M456 384L460 315M469 384L470 315M452 327H473M452 338H473M452 349H473M452 360H473M452 371H473" stroke="#81bbff" strokeWidth="2" />
        <path d="M402 300L407 268H490L518 299 499 316H421Z" fill="#3976d9" />
        <circle cx="451" cy="284" r="37" fill="#133470" stroke="#6297eb" strokeWidth="7" />
        <circle cx="451" cy="284" r="14" fill="#386bd1" strokeWidth="7" />
        <Dish />
        <path d="M0 462L188 451 303 425 349 429 401 419 530 423 621 402 647 410 748 379V484H0Z" fill="url(#hills)" />
        <path d="M0 474L176 453 211 456 322 433 339 436 424 421 532 428 587 411 634 405 660 412 740 392" stroke="#78b3ff" strokeWidth="3" />
        <g fill="#0d2350">{scene.foreground}</g>
      </g>
      <g transform="translate(406 198) rotate(-29)" stroke="#77b6ff" strokeWidth="1.3">
        <path d="M-153 40L0-139 150 41M0-157V-168" strokeDasharray="1.5 1.6" />
        <path d="M-207 0a207 63 0 0 0 414 0" strokeDasharray="1 2" />
      </g>
      <g transform="translate(324 52) rotate(-29)" stroke="#5aa9ff" strokeWidth="1.8" strokeDasharray="2 3">
        <path d="M-11-12Q0-22 11-12M-21-22Q0-38 21-22M-32-33Q0-55 32-33" />
      </g>
    </g>
  </svg>
}

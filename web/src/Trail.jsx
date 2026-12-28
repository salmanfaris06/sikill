function Print({ step, stumble }) {
  return <svg className="print" data-stumble={stumble} style={{ '--step': step }} viewBox="0 0 40 24" aria-hidden="true">
    <g transform="rotate(90) translate(0 -40)">
      <path d="M5 14c-2 5 1 8 1 12 0 5 1 12 6 12s6-6 5-12c-1-4 3-7 2-12-1-4-12-5-14 0Z" />
      <ellipse cx="5.6" cy="5" rx="3.6" ry="4.4" /><ellipse cx="11.6" cy="4.4" rx="2" ry="2.8" />
      <ellipse cx="15.8" cy="5.4" rx="1.8" ry="2.4" /><ellipse cx="19.2" cy="7.4" rx="1.6" ry="2" />
      <ellipse cx="21.6" cy="10.4" rx="1.4" ry="1.7" />
    </g>
  </svg>
}

export default function Trail({ steps, stumbles = 0, label }) {
  return <span className="trail" role="img" aria-label={label}>
    {Array.from({ length: steps }, (_, i) => <Print key={i} step={i} stumble={i < stumbles} />)}
  </span>
}

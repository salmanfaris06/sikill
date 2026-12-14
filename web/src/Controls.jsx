const paths = {
  terminal: 'M4 6l6 6-6 6m9 0h7', copy: 'M9 9h11v12H9zM5 15H3V3h11v2', check: 'M4 12l5 5L20 6',
  external: 'M6 18L18 6M7 6h11v11', right: 'M4 12h16m-7-7 7 7-7 7', down: 'M12 4v16m-7-7 7 7 7-7', up: 'M12 20V4m-7 7 7-7 7 7',
  skills: 'M3 7l9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5', agents: 'M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM12 2v4M8 11v3m8-3v3',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6', signal: 'M2 10v4m5-9v14m5-17v20m5-16v12m5-8v4',
  github: 'M12 .7a11.6 11.6 0 0 0-3.67 22.61c.58.11.8-.25.8-.56v-2.17c-3.24.7-3.92-1.38-3.92-1.38-.52-1.36-1.28-1.72-1.28-1.72-1.06-.72.08-.71.08-.71 1.16.09 1.78 1.2 1.78 1.2 1.03 1.79 2.71 1.28 3.38.97.11-.75.41-1.27.74-1.56-2.59-.29-5.31-1.29-5.31-5.73 0-1.27.45-2.3 1.2-3.11-.12-.3-.52-1.49.11-3.08 0 0 .98-.31 3.19 1.19 1.85-.52 3.96-.52 5.81 0 2.21-1.5 3.18-1.19 3.18-1.19.64 1.59.24 2.78.12 3.08.75.81 1.2 1.84 1.2 3.11 0 4.45-2.73 5.43-5.32 5.72.42.36.79 1.06.79 2.15v3.23c0 .31.21.68.8.56A11.6 11.6 0 0 0 12 .7Z',
}

export function Icon({ name, size = 18 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24">
    {name === 'github' ? <path d={paths.github} fill="currentColor" /> :
      <path d={paths[name]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
  </svg>
}

export function Options({ label, options, value, onChange, suffix = '' }) {
  return <div className="tabset" role="group" aria-label={label}>
    {options.map(option => <button key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)}>
      {option}{suffix}
    </button>)}
  </div>
}

const agentMarks = [
  <g stroke="#eb865d" strokeWidth="2.65">{Array.from({ length: 12 }, (_, i) => i * 30).map(angle => <path key={angle} transform={`rotate(${angle} 12 12)`} d="M12 1v11" />)}</g>,
  <><rect x="1" y="2" width="22" height="20" rx="6" fill="#b5e8f7" /><path d="M6 8l4 4-4 4m6 0h6" stroke="#12283a" strokeWidth="2" fill="none" /></>,
  <><path d="M12 1l10 6v11l-10 5-10-6V7z" fill="#b7bdc9" /><path d="M12 1l10 6-10 5L2 7z" fill="#f0f3ff" /><path d="M12 12l10-5v11l-10 5z" fill="#636c7c" /><path d="M7 8l11 5-5 1-1 5z" fill="#101720" /></>,
  <><path d="M12 0C13 7 17 11 24 12 17 13 13 17 12 24 11 17 7 13 0 12 7 11 11 7 12 0" fill="#679cff" /><path d="M12 0C13 7 17 11 24 12H12Z" fill="#83d7ff" /></>,
  <><rect x="3" y="1" width="18" height="22" rx="2" fill="#a4a9b3" /><path d="M3 1h18v17H3z" fill="#e9e9ed" /><path d="M8 6h8v12H8z" fill="#1a1f28" /></>,
  <path d="M1 5h22v4h-3v12h-5V9H9v12H4V9H1z" fill="#c5afff" />,
  <><rect x="2" y="5" width="20" height="15" rx="6" fill="#96b1c8" /><path d="M6 9h5v5H6zm7 0h5v5h-5z" fill="#101827" /></>,
  <path d="M2 6h20M7 7v13m10-13v13" fill="none" stroke="#62c8a5" strokeWidth="3" />,
]
const colors = ['var(--skill-1)', 'var(--skill-2)', 'var(--skill-3)', 'var(--skill-4)', 'var(--skill-5)', 'var(--skill-6)']
const shapes = ['M3 1h3v2H3zM1 3h2v4H1zm5 0h2v4H6zM3 7h3v2H3Z', 'M4 0h2v4h4v2H6v4H4V6H0V4h4Z', 'M0 2h4v4H0zm6 0h4v4H6zM3 7h4v3H3Z', 'M0 2h3v2H0zm3 2h4v2H3zM7 2h3v2H7zM0 6h3v2H0zm7 0h3v2H7Z', 'M1 0h8v2H1zm0 4h8v2H1zm0 4h8v2H1Z']

export function Mark({ kind, id }) {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24">
    {kind === 'agents' ? agentMarks[id] : <>
      <rect x="1" y="1" width="22" height="22" rx="5" fill="var(--skill-bg)" />
      <path transform="translate(5 5) scale(1.4)" fill={colors[id % colors.length]} d={shapes[id % shapes.length]} />
    </>}
  </svg>
}

import { useId } from 'react'

const paths = {
  terminal: 'M4 6l6 6-6 6m9 0h7', check: 'M4 12l5 5L20 6',
  copy: 'M12 9h6q3 0 3 3v6q0 3-3 3h-6q-3 0-3-3v-6q0-3 3-3ZM5 15q-2 0-2-3V6q0-3 3-3h6q3 0 3 2',
  chevron: 'M6 9l6 6 6-6',
  external: 'M6 18L18 6M7 6h11v11',
  pause: 'M8 5v14M16 5v14', play: 'M6 4l13 8-13 8z',
  github: 'M12 .7a11.6 11.6 0 0 0-3.67 22.61c.58.11.8-.25.8-.56v-2.17c-3.24.7-3.92-1.38-3.92-1.38-.52-1.36-1.28-1.72-1.28-1.72-1.06-.72.08-.71.08-.71 1.16.09 1.78 1.2 1.78 1.2 1.03 1.79 2.71 1.28 3.38.97.11-.75.41-1.27.74-1.56-2.59-.29-5.31-1.29-5.31-5.73 0-1.27.45-2.3 1.2-3.11-.12-.3-.52-1.49.11-3.08 0 0 .98-.31 3.19 1.19 1.85-.52 3.96-.52 5.81 0 2.21-1.5 3.18-1.19 3.18-1.19.64 1.59.24 2.78.12 3.08.75.81 1.2 1.84 1.2 3.11 0 4.45-2.73 5.43-5.32 5.72.42.36.79 1.06.79 2.15v3.23c0 .31.21.68.8.56A11.6 11.6 0 0 0 12 .7Z',
}

export function Icon({ name, size = 16 }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24">
    {name === 'github' ? <path d={paths.github} fill="currentColor" /> :
      <path d={paths[name]} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />}
  </svg>
}

export function Options({ label, options, value, onChange, controls }) {
  const name = useId()
  return <div className="tabset" role="radiogroup" aria-label={label}
    style={{ '--count': options.length, '--selected': options.indexOf(value) }}>
    {options.map(option => <label key={option}>
      <input type="radio" name={name} value={option} checked={value === option}
        aria-controls={controls} onChange={() => onChange(option)} />
      <span>{option}</span>
    </label>)}
  </div>
}

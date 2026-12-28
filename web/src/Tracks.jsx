import { useLayoutEffect, useRef, useState } from 'react'
import Trail from './Trail.jsx'
import { skills, totals } from './sample.js'

const sessionsPerPrint = 10

function SkillDetails({ skill }) {
  const repeats = skill.loads - skill.sessions
  return <>
    <dl>
      <div><dt>Sessions</dt><dd>{skill.sessions}</dd></div>
      <div><dt>Loads</dt><dd>{skill.loads}</dd></div>
      <div><dt>Loaded with another skill</dt><dd>{skill.shared}</dd></div>
      <div><dt>No known outcome</dt><dd>{skill.sessions - skill.observed}</dd></div>
    </dl>
    <p>{repeats > 0
      ? `It loaded more than once in some sessions. That adds ${repeats} ${repeats === 1 ? 'load' : 'loads'} and no sessions.`
      : 'It loaded once in every session where it appeared.'}</p>
  </>
}

export default function Tracks() {
  const [selection, setSelection] = useState('tdd')
  const selected = skills.find(skill => skill.name === selection)
  const pressed = useRef(null)

  function select(name, row) {
    pressed.current = { row, top: row.getBoundingClientRect().top }
    setSelection(name)
  }

  // On narrow screens, closing the details above would pull the pressed row away from the finger.
  useLayoutEffect(() => {
    if (!pressed.current) return
    const { row, top } = pressed.current
    pressed.current = null
    window.scrollBy({ top: row.getBoundingClientRect().top - top, behavior: 'instant' })
  }, [selection])

  return <section className="tracks" id="tour" aria-labelledby="tracks-title">
    <div className="wrap">
      <div className="tracks-head">
        <h2 id="tracks-title">Follow the tracks</h2>
        <p>One print is about ten sessions. This is a synthetic month: {totals.sessions} sessions, {totals.skills} skills.</p>
      </div>
      <div className="tracks-body">
        <ul>
          {skills.map(skill => <li key={skill.name}>
            <button type="button" aria-pressed={skill === selected} onClick={e => select(skill.name, e.currentTarget)}>
              <span>{skill.name}</span>
              <Trail steps={Math.max(1, Math.round(skill.sessions / sessionsPerPrint))} label={`${skill.sessions} sessions`} />
              <span className="track-count" aria-hidden="true">{skill.sessions}</span>
            </button>
            {/* Narrow screens open the details under the row. Wide screens use the card. */}
            {skill === selected && <div className="track-inline"><SkillDetails skill={skill} /></div>}
          </li>)}
        </ul>
        <div className="track-card" aria-live="polite" aria-atomic="true">
          <h3>{selected.name}</h3>
          <SkillDetails skill={selected} />
        </div>
      </div>
    </div>
  </section>
}

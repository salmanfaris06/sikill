import { useEffect, useRef, useState } from 'react'
import claude from '@lobehub/icons-static-svg/icons/claudecode-color.svg'
import codex from '@lobehub/icons-static-svg/icons/codex-color.svg'
import cursor from '@lobehub/icons-static-svg/icons/cursor.svg'
import gemini from '@lobehub/icons-static-svg/icons/geminicli-color.svg'
import opencode from '@lobehub/icons-static-svg/icons/opencode.svg'
import ohMyPi from './oh-my-pi.svg'
import { Icon } from './Controls.jsx'

const items = [
  ['Claude Code', claude],
  ['Codex CLI', codex],
  ['Cursor IDE', cursor, 'monochrome'],
  ['Gemini CLI', gemini],
  ['OpenCode', opencode, 'monochrome'],
  ['Oh My Pi', ohMyPi],
].map(([name, src, className]) => <li key={name}>
  <img className={className} src={src} width="24" height="24" alt="" />{name}
</li>)

export default function AgentMarquee() {
  const viewport = useRef(null)
  const [visible, setVisible] = useState(false)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(viewport.current)
    return () => observer.disconnect()
  }, [])

  return <div className="agent-strip">
    <div className="marquee" ref={viewport}>
      <div className="agent-track" id="agent-track" data-running={visible && !paused}>
        <ul>{items}</ul>
        <ul aria-hidden="true">{items}</ul>
      </div>
    </div>
    <button className="btn marquee-toggle" type="button" aria-controls="agent-track"
      aria-label={paused ? 'Resume agent list' : 'Pause agent list'} onClick={() => setPaused(!paused)}>
      <Icon name={paused ? 'play' : 'pause'} />
    </button>
  </div>
}

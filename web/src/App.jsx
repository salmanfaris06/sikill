import { useEffect, useRef, useState } from 'react'
import { Icon, Options } from './Controls.jsx'
import Observatory from './Observatory.jsx'
import Rankings from './Rankings.jsx'

const repo = 'https://github.com/salmanfaris06/sikill'
const commands = { npm: 'npx sikill@latest', Bun: 'bun x --bun sikill@latest' }

function Brand() {
  return <a className="brand" href="#home" aria-label="Sikill home">
    <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24">
      <path fill="currentColor" d="M1 14h7V8h7V2h8v20H1z" />
      <path fill="var(--bg)" d="M6 17h7v-3h4v-3h2v5h-4v3H6z" />
    </svg>Sikill
  </a>
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuToggle = useRef(null)

  return <header className="mast"
    onClickCapture={event => {
      if (menuOpen && event.target.closest('a')) setMenuOpen(false)
    }}
    onKeyDown={event => {
      if (menuOpen && event.key === 'Escape') {
        setMenuOpen(false)
        menuToggle.current.focus()
      }
    }}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false)
    }}
  >
    <div className="top wrap">
      <Brand />
      <button type="button" className="nav-toggle" ref={menuToggle}
        aria-expanded={menuOpen} aria-controls="main-nav" onClick={() => setMenuOpen(open => !open)}>
        Menu
      </button>
      <nav id="main-nav" className="navlinks" aria-label="Main">
        <a href="#report">Rankings</a>
        <a href="#guide">How it works</a>
        <a href={`${repo}/blob/main/docs/index.md`}>Docs <Icon name="external" size={14} /></a>
      </nav>
      <div className="actions">
        <a className="menu-link" href={repo} aria-label="GitHub repository"><Icon name="github" size={20} /><span className="link-label">GitHub</span></a>
        <a className="btn outline" href="#run"><Icon name="terminal" size={16} />Run locally</a>
      </div>
    </div>
  </header>
}

function Command({ manager = 'npm' }) {
  const [status, setStatus] = useState('')
  const code = useRef(null)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(commands[manager])
      if (!code.current) return
      setStatus('Copied')
    } catch {
      if (!code.current) return
      window.getSelection()?.selectAllChildren(code.current)
      setStatus('Copy the selected command manually.')
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setStatus(''), 2400)
  }

  return <div className="command">
    <div className="copybox">
      <span className="prompt" aria-hidden="true">$</span>
      <code ref={code}>{commands[manager]}</code>
      <button type="button" className="copy" aria-label="Copy command" onClick={copy}>
        <Icon name={status === 'Copied' ? 'check' : 'copy'} />
      </button>
    </div>
    <span className="copy-status" role="status">{status}</span>
  </div>
}

function Intro() {
  return <section className="signal-hero">
    <div className="wrap horizon">
      <div className="intro">
        <div className="caption"><Icon name="signal" size={19} />Local skill analytics</div>
        <h1>Which skills do<br />your agents load?</h1>
        <p className="lede">Sikill reads your local coding sessions. See which skills load most often and compare task outcomes in your terminal.</p>
        <div className="hero-actions">
          <a className="btn" href="#report">Explore sample report <Icon name="down" /></a>
          <Command />
        </div>
      </div>
      <Observatory />
    </div>
  </section>
}

function Install() {
  const [manager, setManager] = useState('npm')
  return <div id="run">
    <h2>Run Sikill locally</h2>
    <p>Paste the command into your terminal. Sikill opens a report for the last 30 days across your projects. Press <code>q</code> to quit.</p>
    <Options label="Package manager" options={Object.keys(commands)} value={manager} onChange={setManager} />
    <Command key={manager} manager={manager} />
    <a className="small-link" href={`${repo}#native-downloads`}>Download a standalone executable <Icon name="external" size={16} /></a>
  </div>
}

function Guide() {
  return <section className="guide wrap" id="guide" aria-label="About Sikill">
    <div>
      <h2>How it works</h2>
      <details open>
        <summary>What counts as a load?</summary>
        <p>Sikill looks for evidence that skill instructions entered the conversation. Installing a skill or mentioning its name doesn’t count.</p>
      </details>
      <details>
        <summary>Why do sessions and loads differ?</summary>
        <p>If an agent loads the same skill three times in one session, Sikill counts three loads and one session for that skill.</p>
      </details>
      <details>
        <summary>Can I compare task outcomes?</summary>
        <p>Press <code>3</code> in the terminal to open Impact. Compare similar tasks with and without a skill. A difference alone doesn’t tell you what caused it.</p>
      </details>
      <details>
        <summary>Where does my history go?</summary>
        <p>Sikill reads local session files and keeps its cache on your machine. The sample on this page uses synthetic sessions and never reads your files.</p>
      </details>
    </div>
    <Install />
  </section>
}

function Footer() {
  return <footer className="foot">
    <div className="wrap space">
      <Brand />
      <nav className="navlinks" aria-label="Resources">
        <a href={`${repo}#supported-agents`}>Supported agents</a>
        <a href={`${repo}/blob/main/docs/metrics.md`}>Counting rules</a>
        <a href={`${repo}/blob/main/docs/index.md`}>Docs</a>
        <a href={`${repo}/blob/main/LICENSE`}>MIT license</a>
      </nav>
    </div>
  </footer>
}

export default function App() {
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <Header />
    <main id="main" tabIndex={-1}>
      <Intro />
      <Rankings />
      <Guide />
    </main>
    <Footer />
  </>
}

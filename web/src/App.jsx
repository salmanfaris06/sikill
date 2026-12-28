import { useRef, useState } from 'react'
import bowlbyLicense from '@fontsource/bowlby-one/LICENSE?url&inline'
import karlaLicense from '@fontsource-variable/karla/LICENSE?url&inline'
import { CommandField, Icon } from './Controls.jsx'
import Tracks from './Tracks.jsx'
import Trail from './Trail.jsx'
import Foot from './Foot.jsx'
import { command, docs, repo } from './links.js'
import { matched, unobserved } from './sample.js'
import { useSeen } from './useSeen.js'

function Header() {
  const [open, setOpen] = useState(false)
  const toggle = useRef(null)
  return <header className="mast wrap" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }} onKeyDown={e => {
    if (open && e.key === 'Escape') {
      setOpen(false)
      toggle.current.focus()
    }
  }} onClickCapture={e => { if (open && e.target.closest('a')) setOpen(false) }}>
    <a className="brand" href="#home" aria-label="Sikill home">Sikill</a>
    <button type="button" ref={toggle} className="nav-toggle" aria-expanded={open} aria-controls="main-nav"
      onClick={() => setOpen(!open)}>Menu <Icon name="chevron" size={14} /></button>
    <nav className="navlinks" id="main-nav" aria-label="Main">
      <a href="#tour">Tracks</a><a href="#outcomes">Outcomes</a><a href="#faq">FAQ</a>
      <a href={`${docs}/index.md`}>Docs</a>
    </nav>
    <a className="btn" href={repo}><Icon name="github" />GitHub</a>
  </header>
}

function Intro() {
  return <section className="hero wrap" aria-labelledby="intro-title">
    <div>
      <h1 id="intro-title">Which skills left a footprint?</h1>
      <p>Sikill walks through the coding history on your computer. It shows which skills your agents loaded and how those tasks turned out.</p>
      <CommandField />
    </div>
    <Foot className="stomp" fetchPriority="high" />
  </section>
}

function Unobserved() {
  return <section className="unobserved wrap" aria-labelledby="unobserved-title">
    <h2 id="unobserved-title">Ten installed skills never took a step</h2>
    <div>
      <p>They sit in the skills folder with no recorded load. Widen the time range before you delete one.</p>
      <ul>{unobserved.map(name => <li key={name}>{name}</li>)}</ul>
    </div>
  </section>
}

function Walk({ title, failed }) {
  const summary = `Test commands failed on ${failed} of ${matched.tasks} tasks`
  return <figure>
    <figcaption><strong>{title}</strong> {summary}</figcaption>
    <Trail steps={matched.tasks} stumbles={failed} label={summary} />
  </figure>
}

function Outcomes() {
  const [walks, seen] = useSeen()
  return <section className="outcomes" id="outcomes" aria-labelledby="outcomes-title">
    <div className="wrap">
      <h2 id="outcomes-title">See where a skill trips</h2>
      <div className="walks" ref={walks} data-seen={seen}>
        <Walk title="With tdd" failed={matched.failedWith} />
        <Walk title="Without it" failed={matched.failedWithout} />
      </div>
      <p>All 40 tasks share the same agent, project, model, task type and companion skills. That’s a reason to read the failures. It doesn’t prove the skill caused them.</p>
    </div>
  </section>
}

const questions = [
  ['What counts as a load?', 'The log has to show that the skill’s instructions entered the conversation. Installing a skill, listing its folder or typing its name doesn’t count. A load doesn’t prove the agent followed the instructions.'],
  ['Where does my history go?', 'Nowhere. Sikill reads logs on your computer. Its local cache stores metrics and identifiers, not prompts, code, commands or tool output. Check project names, skill names and session IDs before you share a report.'],
  ['Why do loads and sessions differ?', 'If an agent loads a skill twice in one conversation, Sikill counts two loads and one session.'],
  ['Can it tell me whether a skill helped?', 'It compares similar tasks with and without the skill. Missing outcomes stay unknown. A difference is a reason to review those tasks. It doesn’t prove the skill caused it.'],
  ['What if a skill never shows up?', 'Before you remove it, widen the time range or check another project. If the log only records token usage, Sikill can’t tell which instructions the agent loaded.'],
  ['How do I run it without installing globally?', <>Run <code>{command}</code> in an interactive terminal, or <code>bun x --bun sikill@latest</code> if you use Bun. Press <kbd>q</kbd> to quit. Add <code>--json</code> to print the report instead. The <a href={`${repo}/releases`}>standalone downloads</a> need neither Node.js nor Bun.</>],
]

function Questions() {
  return <section className="questions wrap" id="faq" aria-labelledby="faq-title">
    <h2 id="faq-title">Before you run it</h2>
    <div>{questions.map(([question, answer]) => <details key={question}>
      <summary>{question}<span aria-hidden="true" /></summary>
      <p>{answer}</p>
    </details>)}</div>
  </section>
}

function Install() {
  return <section className="install" id="run" aria-labelledby="run-title">
    <Foot className="stand" loading="lazy" />
    <div className="wrap">
      <h2 id="run-title">Put your foot down</h2>
      <p>Run it where you code. Overview opens on your last 30&nbsp;days.</p>
      <CommandField />
    </div>
  </section>
}

function Footer() {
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
    </div>
  </footer>
}

export default function App() {
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <Header />
    <main id="main" tabIndex={-1}>
      <Intro />
      <Tracks />
      <Unobserved />
      <Outcomes />
      <Questions />
      <Install />
    </main>
    <Footer />
  </>
}

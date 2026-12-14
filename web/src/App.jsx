import { useEffect, useRef, useState } from 'react'
import interLicense from '@fontsource-variable/inter/LICENSE?url&inline'
import { Icon } from './Controls.jsx'
import AgentMarquee from './AgentMarquee.jsx'
import CaseStudy from './CaseStudy.jsx'
import logo from './logo.png'

const repo = 'https://github.com/salmanfaris06/sikill'
const docs = `${repo}/blob/main/docs`
const command = 'npx sikill@latest'

function Emblem({ size = 32 }) {
  return <img src={logo} width={size} height={size} alt="" />
}

function Brand() {
  return <a className="brand" href="#home" aria-label="Sikill home"><Emblem />Sikill</a>
}

function Header() {
  const [open, setOpen] = useState(false)
  const toggle = useRef(null)
  return <header className="mast" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }} onKeyDown={e => {
    if (open && e.key === 'Escape') {
      setOpen(false)
      toggle.current.focus()
    }
  }} onClickCapture={e => { if (open && e.target.closest('a')) setOpen(false) }}>
    <div className="top wrap">
      <Brand />
      <div className="navigation">
        <button type="button" ref={toggle} className="nav-toggle" aria-expanded={open} aria-controls="main-nav"
          onClick={() => setOpen(!open)}>Menu <Icon name="chevron" size={14} /></button>
        <nav className="navlinks" id="main-nav" aria-label="Main">
          <a href="#tour">Sample report</a><a href="#agents">Agents</a><a href="#faq">FAQ</a>
          <a href={`${docs}/index.md`}>Docs <Icon name="external" size={14} /></a>
        </nav>
      </div>
      <a className="btn" href={repo}><Icon name="github" />Star on GitHub</a>
    </div>
  </header>
}

function Intro() {
  return <section className="cover" aria-labelledby="intro-title">
    <div className="wrap">
      <h1 id="intro-title">Did your agent<br />load that skill?</h1>
      <p className="lede">Sikill reads your local coding history. Follow a skill through the sessions where it loaded and compare task outcomes in your terminal.</p>
      <CommandField />
    </div>
  </section>
}

function Agents() {
  return <section id="agents" className="compat wrap" aria-labelledby="compat-heading">
    <div className="section-head">
      <h2 id="compat-heading">Agents with local history</h2>
      <a className="resource" href={`${repo}#supported-agents`}>All 66 clients <Icon name="external" size={15} /></a>
    </div>
    <AgentMarquee />
    <p>Some clients record activity alone. Sikill only counts a load when the log shows the skill’s instructions entered the conversation.</p>
  </section>
}

function CommandField() {
  const [status, setStatus] = useState('')
  const copied = status === 'Copied'
  const code = useRef(null)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(command)
      if (!code.current) return
      clearTimeout(timer.current)
      setStatus('Copied')
      timer.current = setTimeout(() => setStatus(''), 1500)
    } catch {
      if (!code.current) return
      clearTimeout(timer.current)
      window.getSelection()?.selectAllChildren(code.current)
      setStatus('Copy the selected command manually.')
    }
  }

  return <div className="installer">
    <button className="launch" type="button" aria-label={`Copy command: ${command}`} onClick={copy}>
      <Icon name="terminal" size={18} />
      <code ref={code}>{command}</code>
      <span className="copy-action" aria-hidden="true">
        <Icon name={copied ? 'check' : 'copy'} />{copied ? 'Copied' : 'Copy'}
      </span>
    </button>
    <span className="result" role="status" data-copied={copied}>{status}</span>
  </div>
}

function Install() {
  return <section id="run" className="panorama" aria-labelledby="run-title">
    <Emblem size={48} />
    <h2 id="run-title">See your last 30&nbsp;days in the terminal.</h2>
    <p>Copy the command and run it on the machine where you code.</p>
    <CommandField />
  </section>
}

const questions = [
  ['What is Sikill?', 'Sikill is a free, open-source terminal dashboard for developers who use coding agents. It reads local session history to show which skills loaded and how similar tasks turned out. A skill is a named set of instructions for an agent.'],
  ['When should I run it?', 'After adding a skill, check whether it appeared in your sessions. Before removing it, widen the time range or check another project. Press d to change the period, p to pick a project and r to rescan.'],
  ['Where does my history go?', 'Sikill reads logs on your computer. Its local cache stores metrics and identifiers, not prompts, code, commands or tool output. Check project names, skill names and session IDs before sharing a report. This page uses synthetic examples only.'],
  ['Why do loads and sessions differ?', 'If an agent loads a skill twice in one conversation, Sikill counts two loads and one session for that skill. Installing a skill or mentioning its name doesn’t count. A load doesn’t prove the agent followed the instructions.'],
  ['Can Sikill tell me whether a skill helped?', 'Impact compares outcomes for similar tasks with and without a skill. Only exact matches inform recommendations. Missing outcomes stay unknown. A difference is a reason to review the tasks, not proof that the skill caused it.'],
  ['How do I get a report without installing globally?', <>Run <code>{command}</code> in an interactive terminal. If you use Bun, run <code>bun x --bun sikill@latest</code> instead. Overview opens for the last 30 days. Press <kbd>q</kbd> to quit. Add <code>--json</code> to print the report instead, or <code>--help</code> to check the command without reading history.</>],
]

function Questions() {
  return <section className="questions wrap" id="faq" aria-labelledby="faq-title">
    <h2 id="faq-title">Frequently asked questions</h2>
    <div>{questions.map(([question, answer]) => <details key={question}>
      <summary>{question}<span aria-hidden="true"><Icon name="chevron" /><Icon name="chevron" /></span></summary>
      <p>{answer}</p>
    </details>)}</div>
  </section>
}

function Footer() {
  return <footer className="end">
    <div className="wrap">
      <div>
        <Brand />
        <a href={`${repo}/blob/main/LICENSE`}>MIT License</a>
        <a href={interLicense} download="Inter-OFL.txt">Inter font license</a>
      </div>
      <nav aria-label="Product"><strong>Product</strong><a href="#tour">Explore Sikill</a><a href="#agents">Agents</a><a href="#run">Get Sikill</a></nav>
      <nav aria-label="Documentation"><strong>Documentation</strong><a href={`${docs}/index.md`}>Guides</a><a href={`${docs}/metrics.md`}>Counting rules</a><a href={`${repo}#privacy`}>Privacy</a></nav>
      <nav aria-label="Project"><strong>Project</strong><a href={repo}>GitHub</a><a href={`${repo}/releases`}>Releases</a><a href={`${repo}/issues`}>Issues</a></nav>
    </div>
  </footer>
}

export default function App() {
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <Header />
    <main id="main" tabIndex={-1}>
      <Intro />
      <CaseStudy />
      <aside className="margin-note wrap">
        <h2>What if a skill never shows up?</h2>
        <p>Before you remove it, check Skills → Unobserved. Change the project or widen the time range. If the log only records token usage, Sikill can’t tell which instructions the agent loaded.</p>
      </aside>
      <Agents />
      <Install />
      <Questions />
    </main>
    <Footer />
  </>
}

import { useEffect, useRef, useState } from 'react'
import { Icon } from './Controls.jsx'
import { docs, repo } from './links.js'

/** `home` is the way to the homepage from another page. On the homepage, links stay fragments. */
export default function Header({ home = '' }) {
  const [open, setOpen] = useState(false)
  const toggle = useRef(null)
  const mast = useRef(null)
  // iOS Safari doesn't focus a tapped button, so a tap elsewhere never blurs the header.
  useEffect(() => {
    if (!open) return
    const close = e => { if (!mast.current.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  return <header ref={mast} className="mast" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }} onKeyDown={e => {
    if (open && e.key === 'Escape') {
      setOpen(false)
      toggle.current.focus()
    }
  }} onClickCapture={e => { if (open && e.target.closest('a')) setOpen(false) }}>
    <a className="brand" href={`${home}#home`} aria-label="Sikill home">Sikill</a>
    <button type="button" ref={toggle} className="nav-toggle" aria-expanded={open} aria-controls="main-nav"
      onClick={() => setOpen(!open)}>Menu <Icon name="chevron" size={14} /></button>
    <nav className="navlinks" id="main-nav" aria-label="Main">
      <a href={`${home}#tour`}>Tracks</a><a href={`${home}#outcomes`}>Outcomes</a><a href={`${home}#faq`}>FAQ</a>
      <a href={`${docs}/index.md`}>Docs</a>
    </nav>
    <a className="btn" href={repo}><Icon name="github" />GitHub</a>
  </header>
}

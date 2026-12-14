import { useState } from 'react'
import { Icon, Options } from './Controls.jsx'
import skills from '../../docs/tui/skills.png'
import pairs from '../../docs/tui/pairs.png'
import impact from '../../docs/tui/impact-details.png'

const chapters = [
  {
    label: 'Sessions', image: skills, title: 'Start with the load.',
    description: 'Skills: code-review loaded 165 times across 150 sessions, and tdd loaded in 52 sessions',
    text: <>You installed a test-driven development skill. Did the agent load it? In this sample, <code>tdd</code> appeared in 52 main sessions. The log shows that the instructions entered context. It can’t tell you whether the agent followed them.</>,
    action: <>Open <kbd>2</kbd> Skills, then press <kbd>/</kbd> to search.</>,
  },
  {
    label: 'Companions', image: pairs, title: 'Look at what loaded alongside it.',
    description: 'Patterns: 43 tasks loaded both code-review and tdd',
    text: <>In 43 tasks, <code>tdd</code> appeared alongside <code>code-review</code>. That matters when you compare outcomes. If you ignore the other skills in the task, you could blame the wrong instructions.</>,
    action: <>Open <kbd>5</kbd> Patterns and select the pair.</>,
  },
  {
    label: 'Outcomes', image: impact, title: 'Read the comparison.',
    description: 'Impact: failed test commands in 8 of 20 matched tasks with one tdd installation and 2 of 20 without',
    text: <>For one installation of <code>tdd</code>, test commands failed on 8 of 20 matched tasks, compared with 2 of 20 without it. The tasks share the same agent, project, model, task type and companion skills. Check the failures before you edit the skill. The comparison doesn’t establish a cause.</>,
    action: <>Open <kbd>3</kbd> Impact and press <kbd>Enter</kbd> on a skill.</>,
  },
]

const labels = chapters.map(chapter => chapter.label)

export default function CaseStudy() {
  const [selection, setSelection] = useState(labels[0])
  const chapter = chapters.find(item => item.label === selection)
  return <section id="tour" className="wrap case" aria-label="Sample report">
    <Options label="Chapters" options={labels} value={selection} onChange={setSelection} controls="story preview" />
    <div id="story" className="story-copy" aria-live="polite" aria-atomic="true">
      {chapters.map(item => <div key={item.label} aria-hidden={item !== chapter}>
        <h2>{item.title}</h2>
        <p>{item.text}</p>
        <p className="keys">{item.action}</p>
      </div>)}
    </div>
    <a id="preview" className="terminal" href={chapter.image} target="_blank" rel="noreferrer"
      aria-label={`Open full-size screenshot in a new tab. ${chapter.description}`}>
      <span className="windowbar" aria-hidden="true">
        <Icon name="terminal" />
        <span>sikill</span>
        <Icon name="external" />
      </span>
      <img src={chapter.image} alt={chapter.description} width="1594" height="992" loading="lazy" />
    </a>
  </section>
}

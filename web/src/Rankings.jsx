import { useMemo, useRef, useState } from 'react'
import { Icon, Mark, Options } from './Controls.jsx'
import { rank, sampleReport } from './sample.js'

const previewSize = 5
const trendDays = [6, 5, 4, 3, 2, 1, 0]

function Trend({ values }) {
  const peak = Math.max(1, ...values)
  return <span className="series" role="img" aria-label={`Daily sessions, oldest first: ${values.join(', ')}`}>
    {trendDays.map(daysAgo => {
      const value = values.at(-1 - daysAgo)
      return <i key={daysAgo} data-empty={value === 0 || undefined} style={{ '--bar': `${value / peak * 100}%` }} />
    })}
  </span>
}

function RankingHeader({ kind, sort, onSort }) {
  const direction = sort.ascending ? 'ascending' : 'descending'
  return <thead><tr>
    <th scope="col">#</th><th scope="col">{kind === 'skills' ? 'Skill' : 'Agent'}</th>
    <th scope="col" className="trend">Last 7d</th>
    {['sessions', 'loads'].map(metric => <th key={metric} scope="col" aria-sort={sort.metric === metric ? direction : undefined}>
      <button type="button" className="metric" onClick={() => onSort(metric)} aria-label={`Rank ${kind} by ${metric}`}>
        {sort.metric === metric && <Icon name={sort.ascending ? 'up' : 'down'} size={13} />}
        {metric === 'sessions' ? 'Sessions' : 'Loads'}
      </button>
    </th>)}
  </tr></thead>
}

function RankingTable({ kind, rows, query, sort, onSort, onClear }) {
  const search = query?.trim().toLowerCase() ?? ''
  const matches = []
  for (const [index, row] of rows.entries()) {
    if (search && !row.name.toLowerCase().includes(search)) continue
    matches.push(<tr key={row.id}>
      <td>{index + 1}</td>
      <td><span className="rowname"><Mark kind={kind} id={row.id} />
        {kind === 'skills' ? <code>{row.name}</code> : <span>{row.name}</span>}
      </span></td>
      <td className="trend"><Trend values={row.trend} /></td>
      <td className={sort.metric === 'sessions' ? 'unit' : undefined}>{row.sessions}</td>
      <td className={sort.metric === 'loads' ? 'unit' : undefined}>{row.loads}</td>
    </tr>)
    if (query === null && matches.length === previewSize) break
  }
  if (!matches.length) return <div className="none" role="status">
    No matching {kind}.<br /><button type="button" className="clear" onClick={onClear}>Clear search</button>
  </div>
  return <table>
    <caption className="sr">{kind} ranked by {sort.metric}. Showing {matches.length} of {rows.length}.</caption>
    <RankingHeader kind={kind} sort={sort} onSort={onSort} />
    <tbody>{matches}</tbody>
  </table>
}

function Board({ kind, entries }) {
  const [sort, setSort] = useState({ metric: 'sessions', ascending: false })
  // A collapsed board has no search. Opening it always starts with the full list.
  const [query, setQuery] = useState(null)
  const expanded = query !== null
  const input = useRef(null)
  const rows = useMemo(() => rank(entries, sort), [entries, sort])

  function clearSearch() {
    setQuery('')
    input.current.focus()
  }

  function changeSort(metric) {
    setSort(previous => ({ metric, ascending: previous.metric === metric && !previous.ascending }))
  }

  return <section className="board" aria-label={`${kind} ranking`}>
    <div className="space board-title">
      <h2 className="inline"><Icon name={kind} size={20} />{kind === 'skills' ? 'Skills' : 'Agents'}</h2>
      {rows.length > previewSize && <button type="button" className="more inline" aria-expanded={expanded}
        aria-controls={`list-${kind}`} onClick={() => setQuery(expanded ? null : '')}>
        {expanded ? 'Show less' : `View all ${rows.length}`}<Icon name={expanded ? 'up' : 'right'} size={16} />
      </button>}
    </div>
    <div id={`list-${kind}`}>
      {expanded && <form className="search" role="search" aria-label={`Search ${kind}`} onSubmit={event => event.preventDefault()}>
        <Icon name="search" />
        <label className="sr" htmlFor={`find-${kind}`}>Search {kind}</label>
        <input ref={input} id={`find-${kind}`} type="search" autoComplete="off" spellCheck={false}
          value={query} placeholder={`Search ${kind}`} onChange={event => setQuery(event.target.value)} />
      </form>}
      <RankingTable kind={kind} rows={rows} query={query} sort={sort} onSort={changeSort} onClear={clearSearch} />
    </div>
  </section>
}

export default function Rankings() {
  const [days, setDays] = useState(30)
  const report = useMemo(() => sampleReport(days), [days])
  return <section className="wrap" id="report" aria-label="Sample rankings">
    <div className="reportbar">
      <div className="sample"><strong>Sample report</strong><span className="context"><span className="sep">/</span>{report.sessions} main sessions</span></div>
      <Options label="Sample period" options={[7, 30]} suffix=" days" value={days} onChange={setDays} />
    </div>
    <div className="boards" key={days}>
      <Board kind="skills" entries={report.skills} />
      <Board kind="agents" entries={report.agents} />
    </div>
    <p className="note">A session can include several loads of the same skill. <a className="menu-link" href="#guide">How counts work <Icon name="down" size={14} /></a></p>
  </section>
}

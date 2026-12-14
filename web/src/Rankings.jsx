import { useMemo, useRef, useState } from 'react'
import { Icon, Mark, Options } from './Controls.jsx'
import { rank, sampleReport } from './sample.js'

const pageSize = 5
const trendDays = [6, 5, 4, 3, 2, 1, 0]

function Trend({ values, peak }) {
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

function RankingRow({ kind, row, position, metric, peak }) {
  return <tr>
    <td>{position}</td>
    <td><span className="rowname"><Mark kind={kind} id={row.id} />
      {kind === 'skills' ? <code>{row.name}</code> : <span>{row.name}</span>}
    </span></td>
    <td className="trend"><Trend values={row.trend} peak={peak} /></td>
    <td className={metric === 'sessions' ? 'unit' : undefined}>{row.sessions}</td>
    <td className={metric === 'loads' ? 'unit' : undefined}>{row.loads}</td>
  </tr>
}

function Pagination({ kind, page, lastPage, range, onPage }) {
  const previous = useRef(null)
  const next = useRef(null)

  function goTo(target) {
    onPage(target)
    // At either end the pressed button becomes disabled.
    if (target === 0 || target === lastPage) {
      const enabled = target === 0 ? next : previous
      requestAnimationFrame(() => enabled.current?.focus())
    }
  }

  return <div className="pagination">
    <button type="button" ref={previous} aria-label={`Previous page of ${kind}`} disabled={page === 0}
      onClick={() => goTo(page - 1)}>Previous</button>
    <span aria-live="polite" aria-atomic="true">{range}<span className="sr"> {kind}</span></span>
    <button type="button" ref={next} aria-label={`Next page of ${kind}`} disabled={page === lastPage}
      onClick={() => goTo(page + 1)}>Next</button>
  </div>
}

function RankingTable({ kind, rows, peak, query, sort, onSort, onClear, page, onPage }) {
  const matches = useMemo(() => {
    const search = query?.trim().toLowerCase()
    const indices = []
    for (const [index, row] of rows.entries()) {
      if (!search || row.name.toLowerCase().includes(search)) indices.push(index)
    }
    return indices
  }, [rows, query])

  if (!matches.length) return <div className="none" role="status">
    No matching {kind}.<br /><button type="button" className="clear" onClick={onClear}>Clear search</button>
  </div>

  const lastPage = Math.ceil(matches.length / pageSize) - 1
  const current = Math.min(page, lastPage)
  const start = current * pageSize
  const end = Math.min(start + pageSize, matches.length)
  const range = `${start + 1}–${end} of ${matches.length}`
  return <>
    <table>
      <caption className="sr">{kind} ranked by {sort.metric}. Showing {range}.</caption>
      <RankingHeader kind={kind} sort={sort} onSort={onSort} />
      <tbody>{matches.slice(start, end).map(index => <RankingRow key={rows[index].id} kind={kind}
        row={rows[index]} position={index + 1} metric={sort.metric} peak={peak} />)}</tbody>
    </table>
    {query !== null && <Pagination kind={kind} page={current} lastPage={lastPage} range={range} onPage={onPage} />}
  </>
}

function Board({ kind, entries }) {
  const [sort, setSort] = useState({ metric: 'sessions', ascending: false })
  // A collapsed board has no search. Opening it always starts with the full list.
  const [query, setQuery] = useState(null)
  const [page, setPage] = useState(0)
  const expanded = query !== null
  const input = useRef(null)
  const rows = useMemo(() => rank(entries, sort), [entries, sort])
  const peak = useMemo(() => entries.reduce((max, row) => Math.max(max, ...row.trend), 1), [entries])

  function changeQuery(value) {
    setQuery(value)
    setPage(0)
  }

  function clearSearch() {
    changeQuery('')
    input.current.focus()
  }

  function changeSort(metric) {
    setSort(previous => ({ metric, ascending: previous.metric === metric && !previous.ascending }))
    setPage(0)
  }

  return <section className="board" aria-label={`${kind} ranking`}>
    <div className="space board-title">
      <h2 className="inline"><Icon name={kind} size={20} />{kind === 'skills' ? 'Skills' : 'Agents'}</h2>
      {(expanded || rows.length > pageSize) && <button type="button" className="more inline" aria-expanded={expanded}
        aria-controls={`list-${kind}`} onClick={() => changeQuery(expanded ? null : '')}>
        {expanded ? 'Show less' : `Browse ${rows.length}`}<span className="sr"> {kind}</span>
        <Icon name={expanded ? 'up' : 'right'} size={16} />
      </button>}
    </div>
    <div id={`list-${kind}`}>
      {expanded && <form className="search" role="search" aria-label={`Search ${kind}`} onSubmit={event => event.preventDefault()}>
        <Icon name="search" />
        <label className="sr" htmlFor={`find-${kind}`}>Search {kind}</label>
        <input ref={input} id={`find-${kind}`} type="search" autoComplete="off" spellCheck={false}
          value={query} placeholder={`Search ${kind}`} onChange={event => changeQuery(event.target.value)} />
      </form>}
      <RankingTable kind={kind} rows={rows} peak={peak} query={query} sort={sort} onSort={changeSort}
        onClear={clearSearch} page={page} onPage={setPage} />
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
    <div className="boards">
      <Board kind="skills" entries={report.skills} />
      <Board kind="agents" entries={report.agents} />
    </div>
    <p className="note">
      <span className="trend">Bars show daily sessions on a shared scale within each table. </span>
      A session can include several loads of the same skill. <a className="menu-link" href="#guide">How counts work <Icon name="down" size={14} /></a>
    </p>
  </section>
}

const agents = ['Claude Code', 'Codex CLI', 'Cursor IDE', 'Gemini CLI', 'OpenCode', 'Oh My Pi', 'Copilot CLI', 'Pi']
const skills = [
  'code-review', 'tdd', 'api-design', 'diagnosing-bugs', 'database-review', 'accessibility', 'documentation', 'refactoring',
  'type-check', 'component-design', 'performance-profiling', 'ui-review', 'release-notes', 'schema-migration', 'test-fixtures', 'design-tokens',
  'git-worktrees', 'react-patterns', 'error-handling', 'query-planning', 'mobile-layout', 'cli-design', 'trace-analysis', 'dependency-updates',
  'log-analysis', 'forms-and-inputs', 'package-audit', 'cache-strategy', 'localization', 'css-layout', 'integration-tests', 'data-modeling',
  'typescript-migration', 'technical-writing', 'continuous-integration', 'design-system-review', 'visual-regression', 'accessibility-keyboard-navigation-and-focus-management', 'コードレビュー', 'test-coverage',
]

const sampleDays = 30
const trendDays = 7

function entries(names) {
  return names.map((name, id) => ({ id, name, loads: 0, sessions: 0, trend: Array(trendDays).fill(0) }))
}

// Replaying the same seed keeps both periods on the same synthetic timeline.
export function sampleReport(days) {
  let seed = 2718
  const random = () => (seed = seed * 48271 % 2147483647) / 2147483647
  const report = { skills: entries(skills), agents: entries(agents), sessions: 0 }
  for (let day = 0; day < sampleDays; day++) {
    const count = 4 + Math.floor(random() * 14)
    const inPeriod = day >= sampleDays - days
    const trendDay = day - (sampleDays - trendDays)
    for (let i = 0; i < count; i++) {
      const agent = Math.floor(random() ** 2 * agents.length)
      const names = new Set([random() < .58 ? agent % 4 : Math.floor(random() ** 2 * skills.length)])
      const size = 2 + Math.floor(random() * 4)
      while (names.size < size) names.add(Math.floor(random() ** 2.4 * skills.length))
      const client = report.agents[agent]
      if (inPeriod) {
        report.sessions++
        client.sessions++
        if (trendDay >= 0) client.trend[trendDay]++
      }
      for (const id of names) {
        const loads = random() < .18 ? 2 : 1
        if (!inPeriod) continue
        const skill = report.skills[id]
        client.loads += loads
        skill.sessions++
        skill.loads += loads
        if (trendDay >= 0) skill.trend[trendDay]++
      }
    }
  }
  report.skills = report.skills.filter(row => row.sessions)
  report.agents = report.agents.filter(row => row.sessions)
  return report
}

export function rank(rows, { metric, ascending }) {
  const other = metric === 'loads' ? 'sessions' : 'loads'
  const direction = ascending ? 1 : -1
  return rows.toSorted((a, b) => direction * (a[metric] - b[metric] || a[other] - b[other]) || a.name.localeCompare(b.name, 'en'))
}

// Synthetic 30-day report. The values match the screenshots in docs/tui/.
export const totals = { sessions: 168, skills: 14 }

export const skills = [
  { name: 'code-review', sessions: 150, loads: 165, shared: 130, observed: 128 },
  { name: 'tdd', sessions: 52, loads: 52, shared: 52, observed: 45 },
  { name: 'api-design', sessions: 35, loads: 36, shared: 35, observed: 27 },
  { name: 'diagnosing-bugs', sessions: 33, loads: 35, shared: 33, observed: 31 },
  { name: 'database-review', sessions: 32, loads: 34, shared: 32, observed: 26 },
  { name: 'documentation', sessions: 30, loads: 32, shared: 30, observed: 23 },
  { name: 'accessibility', sessions: 29, loads: 31, shared: 29, observed: 25 },
  { name: 'refactoring', sessions: 28, loads: 31, shared: 28, observed: 21 },
  { name: 'type-check', sessions: 27, loads: 28, shared: 27, observed: 21 },
  { name: 'component-design', sessions: 21, loads: 22, shared: 21, observed: 19 },
  { name: 'release-checks', sessions: 15, loads: 16, shared: 15, observed: 11 },
  { name: 'security-review', sessions: 13, loads: 14, shared: 13, observed: 5 },
  { name: 'performance', sessions: 12, loads: 12, shared: 12, observed: 10 },
  { name: 'test-design', sessions: 8, loads: 8, shared: 8, observed: 6 },
]

export const unobserved = ['animation', 'architecture', 'build-tools', 'copywriting', 'data-modeling',
  'design-tokens', 'forms', 'i18n', 'mobile', 'profiling']

// Matched tasks with a failed test command, for one tdd installation.
export const matched = { tasks: 20, failedWith: 8, failedWithout: 2 }

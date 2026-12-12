import { expect, test } from 'bun:test';
import { agentSources, type AgentCatalog } from '../src/agents';

// Concrete on-disk examples, independent of the registry's roots and patterns.
const files = {
  opencode: '.local/share/opencode/opencode-stable.db',
  claude: '.claude/projects/work/session.jsonl',
  codex: '.codex/sessions/2026/03/04/rollout-1.jsonl',
  cursor: '.config/tokscale/cursor-cache/usage.personal.csv',
  gemini: '.gemini/tmp/project/chats/session-1.json',
  amp: '.config/tokscale/amp-cache/threads/T-42.json',
  droid: '.factory/sessions/work/session.settings.json',
  openclaw: '.openclaw/agents/main/agent/openclaw-agent.sqlite',
  pi: '.pi/agent/sessions/project/session.jsonl',
  kimi: '.kimi/sessions/project/one/wire.jsonl',
  qwen: '.qwen/projects/work/chats/session.jsonl',
  roocode: '.config/Code/User/globalStorage/rooveterinaryinc.roo-cline/tasks/one/ui_messages.json',
  kilocode: '.config/Code/User/globalStorage/kilocode.kilo-code/tasks/one/ui_messages.json',
  mux: '.mux/sessions/work/session-usage.json',
  kilo: '.local/share/kilo/kilo.db',
  crush: '.local/share/crush/projects.json',
  hermes: '.hermes/state.db',
  copilot: '.copilot/otel/events.jsonl',
  goose: '.local/share/goose/sessions/sessions.db',
  codebuff: '.config/manicode/projects/work/chats/one/chat-messages.json',
  antigravity: '.config/tokscale/antigravity-cache/sessions/one.jsonl',
  zed: '.local/share/zed/threads/threads.db',
  kiro: '.kiro/sessions/cli/one.json',
  trae: '.config/tokscale/trae-cache/sessions/one.json',
  warp: '.config/tokscale/warp-cache/usage.json',
  cline: '.config/Code/User/globalStorage/saoudrizwan.claude-dev/tasks/one/ui_messages.json',
  gjc: '.gjc/agent/sessions/project/one.jsonl',
  grok: '.grok/sessions/project/one/updates.jsonl',
  jcode: '.jcode/sessions/session_123.json',
  commandcode: '.commandcode/projects/work/session.jsonl',
  micode: '.local/share/mimocode/mimocode.db',
  'antigravity-cli': '.gemini/antigravity-cli/conversations/one.db',
  junie: '.junie/sessions/one/events.jsonl',
  zcode: '.zcode/projects/work/session.jsonl',
  opencodereview: '.opencodereview/sessions/work/one.jsonl',
  codebuddy: '.codebuddy/projects/work/session.jsonl',
  workbuddy: '.workbuddy/workbuddy.db',
  'devin-cli': '.local/share/devin/cli/sessions.db',
  'devin-desktop': '.config/Devin/User/acp-events/one.ndjson',
  senpi: '.senpi/agent/sessions/work/one.jsonl',
  augment: '.augment/sessions/one.json',
  kimchi: '.config/kimchi/harness/sessions/work/one.jsonl',
  reasonix: '.reasonix/stats/2026-03-04.jsonl',
  'prime-agent': '.prime/agent/sessions/work/one.jsonl',
  freebuff: '.config/manicode/projects/work/chats/one/chat-messages.json',
  cherrystudio: '.config/CherryStudio/Data/Agents/.claude/projects/work/one.jsonl',
  dsh: '.dsh/sessions/work/one/session.v2.jsonl.zstd',
  mcode: '.config/tokscale/headless/mcode/one.jsonl',
  fx: '.fx/sessions/one/usage-v2.json',
  omp: '.omp/agent/sessions/work/one.jsonl',
  lmstudio: '.lmstudio/server-logs/2026-03/server.log',
  unsloth: '.unsloth/studio/studio.db',
  hindsight: '.hindsight/usage/one.jsonl',
  'micode-desktop': '.local/share/mimocode/mimocode.db',
  muse: '.local/share/muse/sessions/work/subagent/one/session.jsonl',
  'antigravity-extension': '.gemini/antigravity/conversations/one.db',
  aside: '.aside/u/account/sessions/one/messages.jsonl',
  vibe: '.vibe/logs/session/session_1/meta.json',
  proma: '.proma/agent-sessions/one.jsonl',
  bb: '.bb/bb.db',
  qoder: '.qoder/projects/work/session.jsonl',
  capy: '.config/tokscale/capy-cache/usage.json',
  raven: '.raven/telemetry/usage-2026-03-04.jsonl',
  empryo: '.empryo/usage/usage-2026-03.jsonl',
  'devin-cloud': '.config/tokscale/devin-cloud-cache/usage.json',
  'factory-cloud': '.config/tokscale/factory-cloud-cache/usage.json',
  synthetic: '.local/share/octofriend/sqlite.db',
  sakana: '.codex/archived_sessions/rollout-fugu.jsonl.zst',
};

function source(catalog: AgentCatalog, id: string, file: string) {
  return catalog[id].sources.find(({ dir, pattern, recursive }) => {
    const root = dir.replaceAll('\\', '/') + '/';
    if (!file.startsWith(root)) return false;
    const path = file.slice(root.length);
    return (recursive !== false || !path.includes('/')) && pattern.test(path);
  });
}

const linux = agentSources('/home/dev', '/project', {}, 'linux');

test('each public agent discovers its native store without scanning home or the whole project', () => {
  expect(Object.keys(linux).sort()).toEqual(Object.keys(files).sort());
  for (const [id, file] of Object.entries(files)) {
    expect(source(linux, id, `/home/dev/${file}`), id).toBeDefined();
    const unrelated = file.slice(0, file.lastIndexOf('/') + 1) + 'unrelated.tmp';
    expect(source(linux, id, `/home/dev/${unrelated}`), id).toBeUndefined();
    for (const { dir } of linux[id].sources) expect(dir).toMatch(/^\/(?:home\/dev|project)\/.+/);
  }
});

test('usage ledgers do not hide transcripts from the same installation', () => {
  for (const id of ['cursor', 'droid', 'mux', 'antigravity', 'trae', 'warp', 'workbuddy', 'reasonix', 'fx', 'hindsight', 'vibe',
    'capy', 'raven', 'empryo', 'devin-cloud', 'factory-cloud'] as const) {
    expect(source(linux, id, `/home/dev/${files[id]}`)?.usageOnly, id).toBe(true);
  }
  for (const [id, file] of [
    ['cursor', '.cursor/projects/work/agent-transcripts/one/one.jsonl'],
    ['droid', '.factory/sessions/work/session.jsonl'], ['mux', '.mux/sessions/work/chat.jsonl'],
    ['workbuddy', '.workbuddy-ai/projects/work/session.jsonl'], ['fx', '.fx/sessions/one/events.jsonl'],
    ['reasonix', '.reasonix/sessions/code-work.jsonl'], ['reasonix', '.reasonix/projects/work/sessions/one.jsonl'],
    ['vibe', '.vibe/logs/session/session_1/messages.jsonl'], ['vibe', '.vibe/logs/session/unified/one/journal/0001.jsonl'],
    ['vibe', '.vibe/logs/session/session_legacy.json'], ['raven', '.raven/workspace/sessions/tui/one.jsonl'],
    ['copilot', '.copilot/session-state/one/events.jsonl'], ['copilot', '.copilot/session-store.db'],
    ['zcode', '.zcode/cli/db/db.sqlite'], ['zcode', '.zcode/projects/work/one.jsonl'],
    ['cline', '.vscode-server/data/User/globalStorage/saoudrizwan.claude-dev/tasks/one/api_conversation_history.json'],
    ['opencode', '.local/share/opencode/storage/part/one/part.json'], ['opencode', '.local/share/opencode/storage/message/one/msg.json'],
    ['opencode', '.local/share/opencode/opencode.db'], ['amp', '.local/share/amp/threads/T-old.json'],
    ['antigravity-cli', '.gemini/antigravity-cli/brain/one/.system_generated/logs/transcript_full.jsonl'],
    ['kiro', '.kiro/sessions/work/sess_one/messages.jsonl'], ['kiro', '.local/share/kiro-cli/data.sqlite3'],
  ]) {
    const match = source(linux, id, `/home/dev/${file}`);
    expect(match, file).toBeDefined();
    expect(match?.usageOnly, file).not.toBe(true);
  }
  expect(source(linux, 'empryo', '/project/.empryo/sessions/one/session.jsonl')).toBeDefined();
  expect(source(linux, 'crush', '/project/.crush/crush.db')).toBeUndefined();
});

test('includes archived, legacy, regional and child sessions', () => {
  for (const [id, file] of [
    ['claude', '.claude/transcripts/one.jsonl'], ['codex', '.codex/archived_sessions/one.jsonl.zst'],
    ['openclaw', '.clawdbot/agents/one/sessions/one.jsonl.deleted.2026-03-04'],
    ['openclaw', '.moltbot/agents/one/agent/openclaw-agent.sqlite'], ['hermes', '.hermes/profiles/work/state.db'],
    ['jcode', '.jcode/sessions/session_123.journal.jsonl'], ['gemini', '.gemini/tmp/work/chats/uuid.jsonl'],
    ['kimi', '.kimi-code/sessions/one/wire.jsonl'], ['kiro', '.kiro/sessions/cli/one.jsonl'],
    ['cline', '.cline/data/sessions/one.messages.json'],
    ['devin-cli', '.local/share/devin/cli/sessions/one/log.jsonl'], ['devin-desktop', '.config/devin/User/acp-messages/one.db'],
    ['senpi', '.omo/agent/sessions/work/one.jsonl'], ['cherrystudio', '.config/CherryStudio/.claude/projects/work/one.jsonl'],
    ['dsh', '.dsh/sessions/work/one/session.jsonl'], ['proma', '.proma-dev/sdk-config/projects/work/one.jsonl'],
    ['bb', '.bb-dev/work/bb.db'], ['qoder', '.qoder-cn/projects/work/session.jsonl'],
  ]) expect(source(linux, id, `/home/dev/${file}`), file).toBeDefined();
  expect(source(linux, 'prime-agent', '/home/dev/.prime/agent/session-artifacts/one/child.jsonl')?.nested).toBe(true);
  expect(source(linux, 'senpi', '/project/.omo/senpi-task/children/one/sessions/child.jsonl')?.nested).toBe(true);
});

test('ignores unrelated files, database sidecars, session indexes and secondary logs', () => {
  for (const [id, file] of [
    ['opencode', '.local/share/opencode/other.db'], ['opencode', '.local/share/opencode/opencode.db-wal'],
    ['micode', '.local/share/mimocode/other.db'], ['micode', '.local/share/mimocode/old/mimocode.db'],
    ['hermes', '.hermes/profiles/work/backup/state.db'], ['cursor', '.config/tokscale/cursor-cache/usage.backup-1.csv'],
    ['warp', '.config/tokscale/warp-cache/archive/usage.json'], ['prime-agent', '.prime/agent/session-artifacts/one/rlm-subagents.jsonl'],
    ['codex', '.codex/sessions/one.jsonl.codex-app-server.json.migrated'],
    ['openclaw', '.openclaw/agents/main/sessions/one.checkpoint.aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.jsonl.zst'],
    ['aside', '.aside/u/account/password-manager/one/messages.jsonl'], ['aside', '.aside/u/account/sessions/one/tmp/messages.jsonl'],
    ['gemini', '.gemini/tmp/project/settings.json'], ['reasonix', '.reasonix/sessions/one.guardian.jsonl'],
    ['vibe', '.vibe/logs/session/.session_index.json'], ['vibe', '.vibe/logs/session/one/attachments/item.json'],
    ['proma', '.proma/agent-sessions/one/download.jsonl'], ['dsh', '.dsh/sessions/work/one/not-session.jsonl'],
  ]) expect(source(linux, id, `/home/dev/${file}`), file).toBeUndefined();
});

test('directory overrides use the supplied home and working directory, not the host process', () => {
  const catalog = agentSources('/home/dev', '/project', {
    PI_CODING_AGENT_DIR: '~/omp', CLAUDE_CONFIG_DIR: 'claude', CODEX_HOME: '/codex', GEMINI_CLI_HOME: '/gemini',
    TOKSCALE_CONFIG_DIR: '/cache', TOKSCALE_HEADLESS_DIR: '/headless', XDG_DATA_HOME: '/data', XDG_CONFIG_HOME: '/cfg',
    HERMES_HOME: '/hermes', GOOSE_PATH_ROOT: '/goose', CODEBUFF_DATA_DIR: '/buff', REASONIX_HOME: '/ignored',
    REASONIX_STATE_HOME: '${STATE:-~/state}', EMPRYO_HOME: '/state', CLINE_SESSION_DATA_DIR: ' ', CLINE_DATA_DIR: '/cli',
    CLINE_DIR: '/ignored', GJC_CONFIG_DIR: '/gjc', PRIME_AGENT_SESSION_DIR: '/prime/logs', VIBE_HOME: '   ',
    COPILOT_OTEL_FILE_EXPORTER_PATH: '/traces/foo+[1].jsonl', QODERCN_CONFIG_DIR: '/cn', KIMI_CODE_HOME: '/kimi',
  }, 'linux');
  for (const [id, file] of [
    ['omp', '/home/dev/omp/sessions/one.jsonl'], ['pi', '/home/dev/.pi/agent/sessions/one.jsonl'],
    ['claude', '/project/claude/transcripts/one.jsonl'], ['codex', '/codex/archived_sessions/one.jsonl'],
    ['sakana', '/codex/sessions/one.jsonl'], ['gemini', '/gemini/tmp/hash/chats/one.jsonl'],
    ['antigravity-cli', '/gemini/antigravity-cli/conversations/one.db'], ['kimi', '/kimi/sessions/one/wire.jsonl'],
    ['warp', '/cache/warp-cache/usage.json'], ['cursor', '/cache/cursor-cache/usage.json'], ['mcode', '/headless/mcode/one.jsonl'],
    ['codex', '/headless/codex/one.jsonl'], ['synthetic', '/data/octofriend/sqlite.db'], ['opencode', '/data/opencode/opencode.db'],
    ['cherrystudio', '/cfg/CherryStudio/.claude/projects/one.jsonl'], ['hermes', '/hermes/profiles/p/state.db'],
    ['goose', '/goose/data/sessions/sessions.db'], ['codebuff', '/buff/projects/work/chats/one/chat-messages.json'],
    ['freebuff', '/buff/projects/work/chats/one/chat-messages.json'], ['reasonix', '/home/dev/state/stats/day.jsonl'],
    ['empryo', '/state/.empryo/usage/usage-2026-03.jsonl'], ['cline', '/cli/sessions/one.messages.json'],
    ['gjc', '/gjc/agent/sessions/work/one.jsonl'], ['gjc', '/data/gjc/sessions/work/one.jsonl'], ['qoder', '/cn/projects/one.jsonl'],
    ['prime-agent', '/prime/session-artifacts/one/child.jsonl'], ['vibe', '/home/dev/.vibe/logs/session/one/messages.jsonl'],
    ['copilot', '/traces/foo+[1].jsonl'],
  ]) expect(source(catalog, id, file), file).toBeDefined();
  for (const id of ['omp', 'codex', 'freebuff', 'goose', 'mcode', 'cursor'] as const) {
    expect(source(catalog, id, `/home/dev/${files[id]}`), id).toBeUndefined();
  }
  expect(source(catalog, 'copilot', '/traces/foo1.jsonl')).toBeUndefined();
  expect(source(catalog, 'cline', '/ignored/data/sessions/one.messages.json')).toBeUndefined();
});

test('extra directories keep drive letters, file restrictions and client boundaries', () => {
  const catalog = agentSources('C:\\Users\\sam', 'C:\\work', {
    TOKSCALE_EXTRA_DIRS: 'claude:D:\\import, invalid, constructor:/unsafe, codex: , dsh:D:\\archive, claude:C:\\work',
    OPENCODE_DB: 'D:\\databases\\custom[1].sqlite',
  }, 'win32');
  expect(source(catalog, 'claude', 'D:/import/work/one.jsonl')).toBeDefined();
  expect(source(catalog, 'codex', 'D:/import/work/one.jsonl')).toBeUndefined();
  expect(source(catalog, 'claude', 'C:/work/work/one.jsonl')).toBeUndefined();
  expect(source(catalog, 'dsh', 'D:/archive/one/session.v2.jsonl.zstd')).toBeDefined();
  expect(source(catalog, 'dsh', 'D:/archive/one/other.jsonl')).toBeUndefined();
  expect(source(catalog, 'opencode', 'D:/databases/custom[1].sqlite')).toMatchObject({ recursive: false });
  expect(source(catalog, 'opencode', 'D:/databases/custom1.sqlite')).toBeUndefined();
});

test('Windows honors roaming and local app data, including Tokscale and the distinct Cursor cache', () => {
  const catalog = agentSources('C:\\Users\\sam', 'D:\\work', { APPDATA: 'R:\\Apps', LOCALAPPDATA: 'L:\\Local' }, 'win32');
  for (const [id, file] of [
    ['amp', 'R:/Apps/tokscale/amp-cache/threads/T-42.json'], ['capy', 'R:/Apps/tokscale/capy-cache/usage.json'],
    ['mcode', 'R:/Apps/tokscale/headless/mcode/one.jsonl'], ['cursor', 'C:/Users/sam/.config/tokscale/cursor-cache/usage.json'],
    ['cline', 'R:/Apps/Code/User/globalStorage/saoudrizwan.claude-dev/tasks/one/api_conversation_history.json'],
    ['copilot', 'R:/Apps/Code/User/workspaceStorage/hash/chatSessions/one.jsonl'], ['kiro', 'R:/Apps/Kiro/User/globalStorage/kiro.kiroagent/one.chat'],
    ['cherrystudio', 'R:/Apps/CherryStudio/Data/Agents/.claude/projects/work/one.jsonl'], ['goose', 'R:/Apps/Block/goose/data/sessions/sessions.db'],
    ['zed', 'L:/Local/Zed/threads/threads.db'], ['devin-cli', 'R:/Apps/devin/cli/sessions.db'], ['devin-desktop', 'R:/Apps/Devin/User/acp-messages/one.db'],
    ['empryo', 'L:/Local/Empryo/usage/usage-2026-03.jsonl'], ['reasonix', 'R:/Apps/reasonix/sessions/work.jsonl'],
    ['hermes', 'L:/Local/hermes/state.db'], ['muse', 'C:/Users/sam/.local/share/muse/sessions/one/session.jsonl'],
  ]) expect(source(catalog, id, file), file).toBeDefined();
  const defaults = agentSources('C:\\Users\\sam', 'D:\\work', {}, 'win32');
  expect(source(defaults, 'warp', 'C:/Users/sam/AppData/Roaming/tokscale/warp-cache/usage.json')).toBeDefined();
  expect(source(defaults, 'zed', 'C:/Users/sam/AppData/Local/Zed/threads/threads.db')).toBeDefined();
});

test('macOS uses Application Support for desktop stores but keeps the Tokscale config under home', () => {
  const mac = agentSources('/Users/sam', '/work', { XDG_CONFIG_HOME: '/other' }, 'darwin');
  for (const [id, file] of [
    ['zed', 'Zed/threads/threads.db'], ['goose', 'goose/sessions/sessions.db'], ['kiro', 'kiro-cli/data.sqlite3'],
    ['devin-desktop', 'devin/User/acp-events/one.ndjson'], ['cherrystudio', 'CherryStudio/.claude/projects/work/one.jsonl'],
    ['kimi', 'kimi-desktop/daimon-share/daimon/runtime/kimi-code/home/sessions/work/one/wire.jsonl'],
    ['roocode', 'Code/User/globalStorage/rooveterinaryinc.roo-cline/tasks/one/ui_messages.json'],
  ]) expect(source(mac, id, `/Users/sam/Library/Application Support/${file}`), file).toBeDefined();
  expect(source(mac, 'warp', '/Users/sam/.config/tokscale/warp-cache/usage.json')).toBeDefined();
});

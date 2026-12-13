import { posix, win32 } from 'node:path';

export type Source = {
  dir: string;
  /** Matched against the path relative to dir, using / on every platform. */
  pattern: RegExp;
  recursive?: boolean;
  maxDepth?: number;
  usageOnly?: boolean;
  format?: 'codex' | 'crush-registry' | 'indexeddb';
  nested?: boolean;
};
export type AgentCatalog = Record<string, { name: string; sources: Source[] }>;

const jsonl = /\.jsonl$/i;
const json = /\.json$/i;
const db = /^[^/]+\.db$/i;
const usage = /^usage(?:\.(?!backup)[^/]+)?\.json$/i;
const thread = /^T-[^/]+\.json$/i;
const kimi = /(?:^|\/)(?:wire|context)\.jsonl$/i;
const prime = /(?:^|\/)(?!rlm-subagents\.jsonl$)[^/]+\.jsonl$/i;
const brain = /^[^/]+\/\.system_generated\/logs\/transcript(?:_full)?\.jsonl$/i;
// Rollout copies may have a compression, reset, deletion or backup suffix. Binding
// metadata and OpenClaw compaction checkpoints are not separate conversations.
const rollout = /(?:^|\/)(?![^/]+\.checkpoint\.[a-f\d-]{36}\.jsonl\b)[^/]+\.jsonl(?:\.(?![^/]*json(?:\.migrated)?$)[^/]+)?$/i;

function tree(dir: string, pattern = jsonl): Source {
  return { dir, pattern };
}

function flat(dir: string, pattern: RegExp): Source {
  return { dir, pattern, recursive: false };
}

function agent(name: string, ...sources: Source[]) {
  return { name, sources };
}

function expand(value: string, home: string, cwd: string, platform: string) {
  const { isAbsolute, normalize, join } = platform === 'win32' ? win32 : posix;
  if (/^~(?:[\\/]|$)/.test(value)) return join(home, value.slice(2));
  return isAbsolute(value) ? normalize(value) : join(cwd, value);
}

export function ompRoot(home: string, cwd: string, env: Record<string, string | undefined>, platform: string) {
  return expand(env.PI_CODING_AGENT_DIR?.trim() || '~/.omp/agent', home, cwd, platform);
}

/** Resolve known stores only. Never follow paths supplied by a transcript. */
export function agentSources(
  home: string, cwd: string, env: Record<string, string | undefined>, platform: string,
): AgentCatalog {
  const windows = platform === 'win32';
  const mac = platform === 'darwin';
  const { basename, dirname, isAbsolute, join, normalize, relative } = windows ? win32 : posix;
  const user = (path: string) => join(home, path);
  function override(key: string) {
    const value = env[key]?.trim();
    return value ? expand(value, home, cwd, platform) : undefined;
  }
  function absolute(key: string) {
    const value = env[key]?.trim();
    return value && isAbsolute(value) ? normalize(value) : undefined;
  }
  const root = (key: string, fallback: string) => override(key) ?? user(fallback);
  const data = absolute('XDG_DATA_HOME') ?? user('.local/share');
  const config = absolute('XDG_CONFIG_HOME') ?? user('.config');
  const app = windows ? absolute('APPDATA') ?? user('AppData/Roaming') : mac ? user('Library/Application Support') : config;
  const local = windows ? absolute('LOCALAPPDATA') ?? user('AppData/Local') : mac ? app : data;
  const tokConfig = override('TOKSCALE_CONFIG_DIR');
  const tok = tokConfig ?? (mac ? user('.config/tokscale') : join(app, 'tokscale'));
  // Cursor's cache predates the platform-specific Tokscale config directory.
  const cursor = tokConfig ?? user('.config/tokscale');
  const headless = override('TOKSCALE_HEADLESS_DIR');
  const captures = headless ? [headless] : [join(tok, 'headless')];
  if (!headless && !tokConfig) {
    if (tok !== user('.config/tokscale')) captures.push(user('.config/tokscale/headless'));
    if (mac) captures.push(join(app, 'tokscale/headless'));
  }
  const cache = (id: string): Source => ({ ...flat(join(tok, `${id}-cache`), usage), usageOnly: true });
  const code = join(app, 'Code/User');
  function extension(id: string) {
    return [code, user('.vscode-server/data/User')].map(dir => tree(join(dir, 'globalStorage', id, 'tasks'),
      /(?:^|\/)(?:api_conversation_history|ui_messages)\.json$/i));
  }
  const cline = override('CLINE_SESSION_DATA_DIR') ?? join(override('CLINE_DATA_DIR') ?? join(root('CLINE_DIR', '.cline'), 'data'), 'sessions');
  const codex = root('CODEX_HOME', '.codex');
  const rollouts = [join(codex, 'sessions'), join(codex, 'archived_sessions'), ...captures.map(dir => join(dir, 'codex'))]
    .map(dir => ({ ...tree(dir, rollout), format: 'codex' as const }));
  const claude = root('CLAUDE_CONFIG_DIR', '.claude');
  const gemini = root('GEMINI_CLI_HOME', '.gemini');
  const grok = root('GROK_HOME', '.grok');
  const primeDir = override('PRIME_AGENT_SESSION_DIR') ?? override('PRIME_AGENT_CODING_AGENT_SESSION_DIR')
    ?? join(root('PRIME_AGENT_CODING_AGENT_DIR', '.prime/agent'), 'sessions');
  const senpi = override('SENPI_CODING_AGENT_SESSION_DIR');
  const hermes = [root('HERMES_HOME', '.hermes')];
  if (windows && !override('HERMES_HOME')) hermes.push(join(local, 'hermes'));
  const goose = absolute('GOOSE_PATH_ROOT');
  const gooseDirs = goose ? [join(goose, 'data/sessions')] : [
    ...(windows ? [join(app, 'Block/goose/data/sessions')] : []), join(data, 'goose/sessions'),
    ...(mac ? [join(app, 'goose/sessions'), join(app, 'Block/goose/sessions')] : []), join(data, 'Block/goose/sessions'),
  ];
  const devin = [join(data, 'devin/cli')];
  if (windows) devin.push(join(app, 'devin/cli'));
  const crush = new Set([join(data, 'crush'), user('.local/share/crush')]);
  if (windows) crush.add(join(local, 'crush'));
  const globalCrush = override('CRUSH_GLOBAL_DATA');
  if (globalCrush) crush.add(globalCrush);
  const mimo = [join(data, 'mimocode')];
  if (mac) mimo.push(join(app, 'orca/mimocode-hooks/shared/data'));
  const mimoStores = mimo.map(dir => flat(dir, /^mimocode(?:-[a-z\d._-]+)?\.db$/i));
  function buff(dir?: string) {
    const roots = dir ? [dir] : ['manicode', 'manicode-dev', 'manicode-staging'].map(channel => user(`.config/${channel}`));
    return roots.map(base => tree(join(base, 'projects'), /(?:^|\/)chat-messages\.json$/i));
  }
  const codebuff = override('CODEBUFF_DATA_DIR');
  const exporter = override('COPILOT_OTEL_FILE_EXPORTER_PATH');
  const opencodeDb = override('OPENCODE_DB');
  function exactFile(file: string) {
    const name = basename(file).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return flat(dirname(file), new RegExp(`^${name}$`, windows ? 'i' : ''));
  }
  const gjc = [user('.gjc/agent/sessions')];
  for (const [key, suffix] of [['GJC_CODING_AGENT_DIR', 'sessions'], ['GJC_CONFIG_DIR', 'agent/sessions'], ['PI_CONFIG_DIR', 'agent/sessions']]) {
    const path = override(key);
    if (path) gjc.push(join(path, suffix));
  }
  if (!windows && absolute('XDG_DATA_HOME')) gjc.push(join(data, 'gjc/sessions'));
  const reasonixRoot = (value?: string) => value?.replace(/\$\{([a-z_]\w*)(?::-([^}]*))?\}/gi,
    (_, name: string, fallback: string) => env[name] || fallback || '').trim();
  const state = reasonixRoot(env.REASONIX_STATE_HOME) || reasonixRoot(env.REASONIX_HOME);
  const reasonix = state ? expand(state, home, cwd, platform) : windows ? join(app, 'reasonix') : user('.reasonix');
  const empryo = windows ? join(local, 'Empryo') : join(absolute('EMPRYO_HOME') ?? home, '.empryo');
  const raven = root('RAVEN_HOME', '.raven');
  const vibe = join(root('VIBE_HOME', '.vibe'), 'logs/session');
  const droid = user('.factory/sessions');
  const mux = user('.mux/sessions');
  const fx = user('.fx/sessions');

  // Keep shared stores under both public IDs. The scanner resolves ownership from
  // the rollout provider, chat's root agent, or MiMo session version, not the path.
  const catalog: AgentCatalog = {
    opencode: agent('OpenCode', flat(join(data, 'opencode'), /^opencode(?:-[a-z\d._-]+)?\.db$/i),
      ...(opencodeDb && /\.(?:db|sqlite3?)$/i.test(opencodeDb) ? [exactFile(opencodeDb)] : []),
      tree(join(data, 'opencode/storage/message'), json), tree(join(data, 'opencode/storage/part'), json)),
    claude: agent('Claude Code', tree(join(claude, 'projects')), tree(join(claude, 'transcripts')),
      { ...flat(join(app, 'Claude/IndexedDB/https_claude.ai_0.indexeddb.leveldb'), /^CURRENT$/), format: 'indexeddb' },
      tree(user('.cc-mirror'), /^[^/]+\/config\/projects\/.+\.jsonl$/i),
      ...['local-agent-mode-sessions', 'claude-code-sessions'].map(dir => tree(join(app, 'Claude', dir),
        /(?:^|\/)\.claude\/(?:projects|transcripts)\/.+\.jsonl$/i))),
    codex: agent('Codex CLI', ...rollouts),
    cursor: agent('Cursor IDE',
      { ...flat(join(cursor, 'cursor-cache'), /^usage(?:\.(?!backup)[^/]+)?\.(?:json|csv)$/i), usageOnly: true },
      tree(user('.cursor/projects'), /^[^/]+\/agent-transcripts\/.+\.jsonl$/i)),
    gemini: agent('Gemini CLI', tree(join(gemini, 'tmp'), /(?:^|\/)(?:chats\/|session-)[^/]+\.jsonl?$/i)),
    amp: agent('Amp', flat(join(tok, 'amp-cache/threads'), thread), flat(join(data, 'amp/threads'), thread)),
    droid: agent('Droid', tree(droid), { ...tree(droid, /\.settings\.json$/i), usageOnly: true }),
    openclaw: agent('OpenClaw', ...['.openclaw', '.clawdbot', '.moltbot', '.moldbot'].flatMap(dir => [
      tree(user(`${dir}/agents`), rollout), tree(user(`${dir}/agents`), /^[^/]+\/agent\/openclaw-agent\.sqlite$/i),
    ]), ...rollouts),
    pi: agent('Pi', tree(user('.pi/agent/sessions'))),
    kimi: agent('Kimi CLI', tree(user('.kimi/sessions'), kimi), tree(join(root('KIMI_CODE_HOME', '.kimi-code'), 'sessions'), kimi),
      ...(mac || windows ? [tree(join(app, 'kimi-desktop/daimon-share/daimon/runtime/kimi-code/home/sessions'), kimi)] : [])),
    qwen: agent('Qwen CLI', tree(user('.qwen/projects'))),
    roocode: agent('Roo Code', ...extension('rooveterinaryinc.roo-cline')),
    kilocode: agent('Kilo Code', ...extension('kilocode.kilo-code')),
    mux: agent('Mux', tree(mux, /(?:^|\/)chat\.jsonl$/i), { ...tree(mux, /(?:^|\/)session-usage\.json$/i), usageOnly: true }),
    kilo: agent('Kilo CLI', flat(join(data, 'kilo'), /^kilo\.db$/i)),
    crush: agent('Crush', ...Array.from(crush, dir => ({ ...flat(dir, /^projects\.json$/i), format: 'crush-registry' as const }))),
    hermes: agent('Hermes Agent', ...hermes.flatMap(dir => [flat(dir, /^state\.db$/i), tree(join(dir, 'profiles'), /^[^/]+\/state\.db$/i)])),
    copilot: agent('Copilot CLI', { ...tree(user('.copilot/otel')), usageOnly: true },
      ...(exporter ? [{ ...exactFile(exporter), usageOnly: true }] : []),
      tree(user('.copilot/session-state'), /^[^/]+(?:\/events)?\.jsonl$/i), flat(user('.copilot'), /^session-store\.db$/i),
      { ...flat(user('.copilot'), /^data\.db$/i), usageOnly: true },
      { ...tree(join(code, 'workspaceStorage'), /^[^/]+\/chatSessions\/[^/]+\.jsonl$/i), maxDepth: 2 },
      flat(join(code, 'globalStorage/emptyWindowChatSessions'), /^[^/]+\.jsonl$/i)),
    goose: agent('Goose', ...gooseDirs.map(dir => flat(dir, /^sessions\.db$/i))),
    codebuff: agent('Codebuff', ...buff(codebuff)),
    antigravity: agent('Antigravity', { ...flat(join(tok, 'antigravity-cache/sessions'), /^[^/]+\.jsonl$/i), usageOnly: true }),
    zed: agent('Zed Agent', flat(join(data, 'zed/threads'), /^threads\.db$/i),
      ...(mac || windows ? [flat(join(local, 'Zed/threads'), /^threads\.db$/i)] : [])),
    kiro: agent('Kiro', flat(user('.kiro/sessions/cli'), /^[^/]+\.jsonl?$/i),
      tree(user('.kiro/sessions'), /^[^/]+\/sess_[^/]+\/messages\.jsonl$/i), flat(join(data, 'kiro-cli'), /^data\.sqlite3$/i),
      ...(mac ? [flat(join(app, 'kiro-cli'), /^data\.sqlite3$/i)] : []),
      ...['Kiro', 'kiro'].map(dir => tree(join(app, dir, 'User/globalStorage/kiro.kiroagent'), /(?:^|\/)(?:[^/.]+|[^/]+\.(?:chat|json))$/i))),
    trae: agent('Trae', { ...flat(join(tok, 'trae-cache/sessions'), /^[^/]+\.json$/i), usageOnly: true }),
    warp: agent('Warp', cache('warp')),
    cline: agent('Cline', ...extension('saoudrizwan.claude-dev'), tree(cline, /\.messages\.json$/i)),
    gjc: agent('Gajae-Code', ...gjc.map(dir => tree(dir))),
    grok: agent('Grok Build', tree(join(grok, 'sessions'), /(?:^|\/)updates\.jsonl$/i),
      { ...flat(join(grok, 'logs'), /^unified\.jsonl$/i), usageOnly: true }),
    jcode: agent('Jcode', tree(join(root('JCODE_HOME', '.jcode'), 'sessions'), /(?:^|\/)session_[^/]+\.(?:json|journal\.jsonl)$/i)),
    commandcode: agent('Command Code', tree(user('.commandcode/projects'))),
    micode: agent('MiMo Code', ...mimoStores),
    'antigravity-cli': agent('Antigravity CLI', flat(join(gemini, 'antigravity-cli/conversations'), db),
      tree(join(gemini, 'antigravity-cli/brain'), brain),
      tree(user('.t3/userdata/providers/antigravity'), /^[^/]+\/antigravity-acp\/conversations\/[^/]+\.db$/i)),
    junie: agent('Junie', tree(user('.junie/sessions'), /(?:^|\/)events\.jsonl$/i)),
    zcode: agent('ZCode', tree(user('.zcode/projects')), flat(user('.zcode/cli/db'), /^db\.sqlite$/i)),
    opencodereview: agent('OpenCodeReview', tree(user('.opencodereview/sessions'))),
    codebuddy: agent('CodeBuddy', tree(user('.codebuddy/projects')),
      ...['CodeBuddyIDE', 'VSCode'].map(dir => ({ ...tree(join(local, 'CodeBuddyExtension/Logs', dir), /\.log$/i), usageOnly: true })),
      ...['CodeBuddy CN', 'Code'].map(dir => ({ ...tree(join(app, dir, 'logs'), /(?:^|\/)Tencent-Cloud\.coding-copilot\/.+\.log$/i), usageOnly: true }))),
    workbuddy: agent('WorkBuddy', ...['.workbuddy', '.workbuddy-ai'].flatMap(dir => [
      tree(user(`${dir}/projects`)), { ...flat(user(dir), /^workbuddy\.db$/i), usageOnly: true },
    ])),
    'devin-cli': agent('Devin CLI', ...devin.flatMap(dir => [flat(dir, /^sessions\.db$/i), tree(join(dir, 'sessions'), /^[^/]+\/log\.jsonl$/i)])),
    'devin-desktop': agent('Devin Desktop', ...['Devin', 'devin'].flatMap(dir => [
      flat(join(app, dir, 'User/acp-messages'), db), flat(join(app, dir, 'User/acp-events'), /^[^/]+\.ndjson$/i),
    ])),
    senpi: agent('Senpi (OmO Native)', tree(join(root('SENPI_CODING_AGENT_DIR', '.senpi/agent'), 'sessions')),
      ...(senpi ? [tree(senpi)] : []), tree(user('.omo/agent/sessions')),
      { ...tree(join(cwd, '.omo/senpi-task/children')), nested: true }, { ...tree(user('.omo/senpi-task/children')), nested: true },
      { ...tree(user('.omo/agent/projects'), /^[^/]+\/senpi-task\/children\/.+\.jsonl$/i), nested: true },
      { ...tree(user('.omo/memory/agents'), /^[^/]+\/runtime\/transcripts\/.+\.jsonl$/i), nested: true }),
    augment: agent('Augment Code', flat(user('.augment/sessions'), /^[^/]+\.json$/i)),
    kimchi: agent('Kimchi', tree(join(root('KIMCHI_CODING_AGENT_DIR', '.config/kimchi/harness'), 'sessions'))),
    reasonix: agent('Reasonix', { ...flat(join(reasonix, 'stats'), /^[^/]+\.jsonl$/i), usageOnly: true },
      flat(join(reasonix, 'sessions'), /^(?!.*\.(?:events|guardian|conflicts|wire|adjudication|execution)\.jsonl$)[^/]+\.jsonl$/i),
      tree(join(reasonix, 'projects'), /^[^/]+\/sessions\/(?!.*\.(?:events|guardian|conflicts|wire|adjudication|execution)\.jsonl$)[^/]+\.jsonl$/i)),
    'prime-agent': agent('Prime Agent', tree(primeDir, prime), { ...tree(join(dirname(primeDir), 'session-artifacts'), prime), nested: true }),
    freebuff: agent('Freebuff', ...buff(override('FREEBUFF_DATA_DIR') ?? codebuff)),
    cherrystudio: agent('Cherry Studio', tree(join(app, 'CherryStudio/Data/Agents/.claude/projects')), tree(join(app, 'CherryStudio/.claude/projects')),
      { ...flat(join(app, 'CherryStudio/Data'), /^cherrystudio\.sqlite$/i), usageOnly: true }),
    dsh: agent('DeepSeek Harness', tree(join(root('DSH_HOME', '.dsh'), 'sessions'), /(?:^|\/)session(?:\.v\d+)?\.jsonl(?:\.zstd)?$/i)),
    mcode: agent('MiniMax Code', ...captures.map(dir => tree(join(dir, 'mcode')))),
    fx: agent('Fx', tree(fx, /(?:^|\/)events\.jsonl$/i), { ...tree(fx, /(?:^|\/)usage-v2\.json$/i), usageOnly: true }),
    omp: agent('Oh My Pi', tree(join(ompRoot(home, cwd, env, platform), 'sessions'))),
    lmstudio: agent('LM Studio', { ...tree(join(root('LM_STUDIO_HOME', '.lmstudio'), 'server-logs'), /\.log$/i), usageOnly: true }),
    unsloth: agent('Unsloth', flat(root('UNSLOTH_STUDIO_HOME', '.unsloth/studio'), /^studio\.db$/i)),
    hindsight: agent('Hindsight', { ...flat(join(root('HINDSIGHT_HOME', '.hindsight'), 'usage'), /^[^/]+\.jsonl$/i), usageOnly: true }),
    'micode-desktop': agent('Xiaomi MiMo AI', ...mimoStores),
    muse: agent('Muse Code', tree(join(data, 'muse/sessions'), /(?:^|\/)session\.jsonl$/i)),
    'antigravity-extension': agent('Antigravity IDE Extension', flat(user('.gemini/antigravity/conversations'), db),
      tree(user('.gemini/antigravity/brain'), brain)),
    aside: agent('Aside', tree(user('.aside/u'), /^[^/]+\/sessions\/[^/]+\/messages\.jsonl$/i)),
    vibe: agent('Mistral Vibe', flat(vibe, /^[^./][^/]*\.json$/i),
      tree(vibe, /^(?:unified\/)?[^/]+\/(?:messages|tool-calls|host-effects|journal\/[^/]+)\.jsonl$/i),
      { ...tree(vibe, /^(?:unified\/)?[^/]+\/meta\.json$/i), usageOnly: true }),
    proma: agent('Proma', ...['.proma', '.proma-dev'].flatMap(dir => [flat(user(`${dir}/agent-sessions`), /^[^/]+\.jsonl$/i),
    tree(user(`${dir}/sdk-config/sessions`)), tree(user(`${dir}/sdk-config/projects`)),
    ])),
    bb: agent('BB', flat(root('BB_DATA_DIR', '.bb'), /^bb\.db$/i), tree(user('.bb-dev'), /^[^/]+\/bb\.db$/i)),
    qoder: agent('Qoder', tree(join(root('QODER_CONFIG_DIR', '.qoder'), 'projects')), tree(join(root('QODERCN_CONFIG_DIR', '.qoder-cn'), 'projects'))),
    capy: agent('Capy', cache('capy')),
    raven: agent('Raven', { ...flat(join(raven, 'telemetry'), /^usage-\d{4}-\d{2}-\d{2}\.jsonl$/i), usageOnly: true },
      tree(join(raven, 'workspace/sessions'), /^[^/]+\/[^/]+\.jsonl$/i)),
    empryo: agent('Empryo', { ...flat(join(empryo, 'usage'), /^usage-\d{4}-\d{2}\.jsonl$/i), usageOnly: true },
      tree(join(cwd, '.empryo/sessions'), /^(?:[^/]+\/session|[^/]+)\.jsonl$/i), tree(join(empryo, 'sessions'), /^(?:[^/]+\/session|[^/]+)\.jsonl$/i)),
    'devin-cloud': agent('Devin Cloud', cache('devin-cloud')),
    'factory-cloud': agent('Factory Cloud', cache('factory-cloud')),
    synthetic: agent('Synthetic', flat(join(data, 'octofriend'), /^sqlite\.db$/i)),
    sakana: agent('Sakana Fugu', ...rollouts),
  };
  // Split just the first colon so drive-qualified paths remain intact. Extra
  // directories use the client's filename rules, never a catch-all glob.
  if (env.TOKSCALE_EXTRA_DIRS) {
    for (const entry of env.TOKSCALE_EXTRA_DIRS.split(',')) {
      const colon = entry.indexOf(':');
      const id = entry.slice(0, colon).trim();
      const path = entry.slice(colon + 1).trim();
      if (colon <= 0 || !path || !Object.hasOwn(catalog, id)) continue;
      const dir = expand(path, home, cwd, platform);
      if (!relative(home, dir) || !relative(cwd, dir) || dirname(dir) === dir) continue;
      const { sources } = catalog[id];
      const patterns = new Set<string>();
      for (const source of sources) if (source.dir === dir) patterns.add(source.pattern.toString());
      sources.forEach(source => {
        const pattern = source.pattern.toString();
        if (source.nested || source.format === 'indexeddb' || source.format === 'crush-registry' || patterns.has(pattern)) return;
        patterns.add(pattern);
        sources.push({ ...source, dir });
      });
    }
  }
  return catalog;
}

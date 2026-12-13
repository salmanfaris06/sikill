export const unknownAgent = 'Unknown agent. Use --agents to list valid IDs.';
export const invalidScope = 'Use --sessions DIR with at most one --agent ID.';
export const invalidCache = 'Use a new file or an existing Sikill cache for --db.';
const unreadableRoot = 'Cannot read the session directory. Check --sessions and read permissions.';

// Only catalog text and agent IDs enter reports. Parser and OS errors can contain private data.
function issue(issue: string, impact: string, action: string) {
  return { issue, impact, action };
}

export const scanIssues = {
  'missing-directory': issue('Missing directory', 'The scan found no history in this directory.',
    'Check the directory passed to --sessions or restore the missing folder.'),
  'unreadable-directory': issue('Unreadable directory', 'History under this directory was skipped.',
    'Check directory permissions and whether the folder is still available.'),
  'unreadable-file': issue('Unreadable file', 'The scan could not read this history file.',
    'Check file permissions and whether the file was moved or is in use.'),
  'invalid-header': issue('Invalid session header', 'The entire OMP session was skipped.',
    'Check that each JSONL file has one session header with a valid id and cwd.'),
  'unrecognized-session': issue('Unrecognized session', 'The import could not identify a session in this file.',
    'Check the transcript format and the agent selected with --agent.'),
  'invalid-transcript': issue('Invalid transcript', 'The scan skipped a transcript it could not parse.',
    'Check the export format and file integrity. Export a fresh copy if available.'),
  'invalid-compression': issue('Unreadable compressed log', 'The scan could not decompress the transcript.',
    'Check the compression format and try a fresh export or a verified backup.'),
  'invalid-usage': issue('Invalid usage data', 'Usage evidence from this file is unavailable.',
    'Refresh the local usage export and check its format.'),
  'invalid-registry': issue('Invalid project registry', 'The scan could not discover projects from this registry.',
    'Check the Crush project registry or import a transcript with --sessions.'),
  'invalid-manifest': issue('Invalid storage manifest', 'The scan could not verify the local IndexedDB store.',
    'Let the agent finish writing, then rescan or import an exported transcript.'),
  'database-busy': issue('Database busy', 'The scan could not read the database while it was locked.',
    'Wait for the write to finish or close the agent, then rescan.'),
  'database-read': issue('Database read failed', 'The scan skipped this database, including its sessions.',
    'Check read access and database integrity. Try a consistent backup if available.'),
  'archive-digest': issue('Archive checksum mismatch', 'The scan skipped this archive. Other records can still count.',
    'Check the archive against a verified backup or export it again.'),
  'record-decode': issue('Unreadable record', 'The scan skipped a stored thread or archive. Other records can still count.',
    'Check the record encoding or import an uncompressed transcript.'),
  'skill-directory': issue('Skill directory unavailable', 'Skills from this directory are missing from the inventory.',
    'Check the skills directory and its read permissions. Verify any --skills paths.'),
  'skill-read': issue('Unreadable skill file', 'The scan skipped this installation in the skill inventory.',
    'Check read access to SKILL.md and the target of any symbolic link.'),
  'skill-yaml': issue('Invalid skill YAML', 'This installation was skipped. Recorded loads still count.',
    'Check the YAML between the opening and closing --- lines in SKILL.md.'),
  'skill-name': issue('Invalid skill name', 'This installation was skipped. Recorded loads still count.',
    'Check the name in SKILL.md and the skill directory name.'),
};

export type ScanDiagnostic = {
  agent: string | null;
  code: keyof typeof scanIssues;
  count: number;
} & ReturnType<typeof issue>;

export function diagnostic(cause: unknown): string {
  if (cause instanceof Error) {
    const { message } = cause;
    if (message === unknownAgent || message === invalidScope || message === invalidCache || message === unreadableRoot) return message;
  }
  return 'Could not open the report. Check --help, input paths and permissions.';
}

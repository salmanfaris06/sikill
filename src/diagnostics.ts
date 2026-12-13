export const unknownAgent = 'Unknown agent. Use --agents to list valid IDs.';
export const invalidScope = 'Use --sessions DIR with at most one --agent ID.';
const unreadableRoot = 'Cannot read the session directory. Check --sessions and read permissions.';

export function diagnostic(cause: unknown): string {
  if (cause instanceof Error) {
    const { message } = cause;
    if (message === unknownAgent || message === invalidScope || message === unreadableRoot) return message;
  }
  return 'Could not open the report. Check --help, input paths and permissions.';
}

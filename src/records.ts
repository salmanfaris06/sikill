export type RecordData = Record<string, unknown>;
const empty: RecordData = {};

export function object(value: unknown): RecordData {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as RecordData : empty;
}

export function* items(value: unknown) {
  if (Array.isArray(value)) for (const item of value) yield object(item);
}

export function omittedInstructions(text: string) {
  return /^\s*Error:/i.test(text)
    || /^\s*\[(?:copilot:elided|truncated|pruned|output (?:pruned|removed|truncated)|content (?:removed|omitted)|some lines truncated|\d+ more lines in )\b/im.test(text);
}

export function partial(data: RecordData) {
  return data.partial === true || data.truncated === true || data.isTruncated === true || data.is_truncated === true
    || object(data.metadata).truncated === true || object(data.details).truncated === true;
}

export function failed(data: RecordData) {
  return data.isError === true || data.is_error === true || data.success === false || data.failed === true
    || !!data.error || data.status === 'failed' || data.status === 'error' || data.status === 'cancelled'
    || data.status === 'canceled';
}

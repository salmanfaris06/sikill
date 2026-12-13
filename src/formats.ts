import { failed, object, partial, type RecordData } from './records';

function* items(value: unknown) {
  if (Array.isArray(value)) for (const item of value) yield object(item);
}

function call(id: unknown, name: unknown, input: unknown, timestamp: unknown, model?: unknown) {
  return { role: 'assistant', timestamp, model, tool_calls: [{ id, function: { name, arguments: input } }] };
}

function result(id: unknown, content: unknown, timestamp: unknown, data: RecordData, error = false) {
  return {
    role: 'tool', tool_call_id: id, content, timestamp, isError: error || failed(data),
    truncated: partial(data), exitCode: data.exitCode ?? data.exit_code
  };
}

function skill(data: RecordData, timestamp: unknown, id?: unknown) {
  return {
    type: 'skill_loaded', id, timestamp, name: data.name, path: data.path || undefined,
    content: data.content, isError: failed(data) || partial(data) || typeof data.content !== 'string'
      || /^\s*(?:Error:|\[(?:copilot:elided|output truncated|content omitted|truncated)\b)/i.test(data.content),
  };
}

function copilot(row: RecordData) {
  const data = object(row.data);
  const { timestamp, id } = row;
  switch (row.type) {
    case 'session.start':
      return { type: 'session', id: data.sessionId, cwd: object(data.context).cwd, timestamp: data.startTime ?? timestamp };
    case 'user.message':
      return { role: 'user', id, content: data.content, timestamp };
    case 'assistant.message':
      return { role: 'assistant', id, model: data.model, timestamp };
    case 'skill.invoked':
      return skill(data, timestamp, id);
    case 'tool.execution_start':
      // Copilot's skill tool returns an acknowledgement. Only skill.invoked contains the injected body.
      if (typeof data.toolName !== 'string' || data.toolName.toLowerCase() === 'skill' || data.mcpServerName) return row;
      return call(data.toolCallId, data.toolName, data.arguments, timestamp, data.model);
    case 'tool.execution_complete': {
      const output = object(data.result);
      return result(data.toolCallId, output.content, timestamp, { ...output, partial: partial(data) || partial(output) },
        data.success !== true || failed(data));
    }
    default: return row;
  }
}

function kimi(row: RecordData) {
  if (row.type === 'context.append_message') return { ...object(row.message), timestamp: row.time };
  if (row.type === 'context.append_loop_event') {
    const event = object(row.event);
    if (event.type === 'tool.call') return call(event.toolCallId, event.name, event.args ?? event.argsRaw, row.time);
    if (event.type === 'tool.result') {
      const value = object(event.result);
      return result(event.toolCallId, value.output, row.time, value, failed(event));
    }
  }
  const message = object(row.message);
  const payload = object(message.payload);
  switch (message.type) {
    case 'TurnBegin': return { role: 'user', content: payload.user_input, timestamp: row.timestamp };
    case 'ToolCall': return { role: 'assistant', tool_calls: [payload], timestamp: row.timestamp };
    case 'ToolResult': {
      const value = object(payload.return_value);
      const note = typeof value.message === 'string' ? value.message : '';
      const count = /^(\d+) lines read from file starting from line (\d+)\. Total lines in file: (\d+)\./.exec(note);
      const partial = (count && (count[2] !== '1' || count[1] !== count[3])) || /were truncated|Max \d+ (lines|bytes) reached/.test(note);
      return result(payload.tool_call_id, value.output, row.timestamp, value, value.is_error !== false || !!partial || failed(payload));
    }
    default: return row;
  }
}

function* acp(row: RecordData) {
  const params = object(row.params);
  const update = object(row.notification ?? params.update ?? row);
  const meta = object(update._meta);
  const timestamp = object(params._meta).agentTimestampMs ?? meta.agentTimestampMs ?? params.timestamp ?? row.timestamp;
  if (update.sessionUpdate === 'user_message_chunk' || update.sessionUpdate === 'agent_message_chunk') {
    yield { role: update.sessionUpdate === 'user_message_chunk' ? 'user' : 'assistant', content: [update.content], timestamp, sessionId: params.sessionId };
    return;
  }
  if (update.sessionUpdate !== 'tool_call' && update.sessionUpdate !== 'tool_call_update') {
    yield row;
    return;
  }
  const tool = object(meta['x.ai/tool']);
  const input = object(tool.input ?? update.rawInput);
  const name = tool.name ?? meta['cognition.ai/inferenceToolName'] ?? input.variant ?? (update.kind === 'read' ? 'read' : undefined);
  const id = update.toolCallId;
  // ACP updates can repeat the original arguments. Use the call id to collapse those repeats.
  if (typeof id === 'string' && name && (tool.input || update.rawInput)
    && !(name === 'skill' && input.command != null && input.command !== 'invoke')) {
    yield { ...call(id, name, input, timestamp), id: `acp:${id}`, sessionId: params.sessionId };
  }
  if (update.status !== 'completed' && update.status !== 'failed') return;
  const output = object(update.rawOutput);
  const file = object(output.FileContent);
  let content = file.raw_output ?? file.content ?? output.content ?? output.output ?? update.rawOutput;
  if (content == null && Array.isArray(update.content)) {
    content = update.content.map(block => block?.type === 'content' ? block.content : block);
  }
  yield result(id, content, timestamp, output, update.status !== 'completed' || failed(update) || failed(file)
    || file.offset != null || file.limit != null);
}

function* dsh(row: RecordData) {
  const data = object(row.data);
  const message = object(data.message ?? data);
  const source = object(message.source);
  const timestamp = row.time;
  switch (row.type) {
    case 'user/message': {
      if (source.kind === 'skill-invocation' && source.form === 'instructions') {
        for (const block of items(message.content)) {
          if (block.type !== 'text' || typeof block.text !== 'string') continue;
          const body = /<skill_instructions>\s*([\s\S]*?)\s*<\/skill_instructions>\s*<\/skill_content>\s*$/.exec(block.text);
          if (body && !failed(message) && !failed(block)) yield skill({ name: source.name, content: body[1] }, timestamp, message.id);
        }
      } else if (source.kind === 'user') yield { role: 'user', content: message.content, timestamp };
      return;
    }
    case 'assistant/message':
      yield { role: 'assistant', model: source.model, usage: data.usage, timestamp };
      for (const block of items(message.content)) {
        if (block.type === 'tool-call' && typeof block.id === 'string') {
          yield { ...call(block.id, block.name, block.arguments, timestamp, source.model), id: `dsh:${block.id}` };
        }
      }
      return;
    case 'tool/call':
      if (typeof data.callId === 'string') yield { ...call(data.callId, data.name, data.arguments, timestamp), id: `dsh:${data.callId}` };
      return;
    case 'tool/result':
      yield result(message.toolCallId, message.content, timestamp, message, failed(data) || failed(object(data.meta)));
      return;
    default: yield row;
  }
}

// Only the adapter can supply this role. A string in a transcript cannot impersonate it.
export const museToolCall = Symbol('Muse tool call');

function* muse(row: RecordData) {
  const stream = object(row.stream);
  const payload = object(row.payload);
  const event = object(payload.event);
  const timestamp = typeof row.recorded_at === 'number' ? Math.floor(row.recorded_at / 1000) : undefined;
  if (stream.kind === 'session' && row.payload_type === 'runtime.session.metadata') {
    const record = object(payload.record);
    yield { sessionId: stream.id, cwd: record.workspace_root, timestamp };
  } else if (stream.kind === 'session' && row.payload_type === 'runtime.session' && payload.kind === 'run') {
    if (event.kind === 'started' && event.prompt) yield { role: 'user', sessionId: stream.id, content: event.prompt, timestamp };
    else if (event.kind === 'model_completed') yield { role: 'assistant', model: event.model, usage: event.usage, timestamp };
    else if (event.kind === 'assistant_tool_calls_committed') {
      for (const tool of items(event.tool_calls)) {
        yield { role: museToolCall, call_id: tool.call_id, name: tool.name, args: tool.args, timestamp };
      }
    } else if (event.kind === 'tool_result_batch_committed' || event.kind === 'tool_results_committed') {
      for (const item of items(event.results)) yield museResult(item, timestamp, failed(event));
    } else if (event.kind === 'tool_result' || event.kind === 'tool_result_committed') {
      yield museResult(event, timestamp, false);
    } else yield row;
  } else yield row;
}

function museResult(item: RecordData, timestamp: unknown, error: boolean) {
  const id = item.tool_call_id ?? item.call_id;
  const text = item.text ?? item.output ?? item.result;
  // Muse stores terminal results as JSON strings, including exit and truncation flags.
  if (typeof text === 'string' && text.startsWith('{')) {
    let output: RecordData;
    try { output = object(JSON.parse(text)); }
    catch (exception) { if (exception instanceof SyntaxError) return result(id, text, timestamp, item, true); throw exception; }
    if ('exit_code' in output || 'output' in output || failed(output)) {
      return result(id, output.output, timestamp, output, error || failed(item));
    }
  }
  return result(id, text, timestamp, item, error);
}

function kiroText(content: unknown) {
  let text = '';
  for (const part of items(content)) if (part.kind === 'text' && typeof part.data === 'string') text += part.data;
  return text;
}

function* kiro(row: RecordData) {
  const data = object(row.data);
  const timestamp = object(data.meta).timestamp ?? row.timestamp;
  const payload = object(row.payload);
  if (row.kind === 'Prompt') yield { role: 'user', content: kiroText(data.content), timestamp };
  else if (row.kind === 'AssistantMessage' || row.kind === 'ToolResults') {
    for (const part of items(data.content)) {
      const tool = object(part.data);
      if (part.kind === 'toolUse' && row.kind === 'AssistantMessage') {
        const ops = object(tool.input).operations;
        const input = tool.name === 'read' && Array.isArray(ops)
          ? ops.length === 1 && ops[0]?.mode === 'File' ? ops[0] : undefined
          : tool.input;
        yield call(tool.toolUseId, tool.name, input, timestamp);
      } else if (part.kind === 'toolResult' && row.kind === 'ToolResults') {
        yield result(tool.toolUseId, kiroText(tool.content), timestamp, tool, tool.status !== 'success');
      }
    }
  } else if (payload.type === 'tool_call') {
    if (payload.status === 'completed' || payload.status === 'approved') yield call(payload.toolCallId, payload.toolName, payload.args, timestamp);
  } else if (payload.type === 'tool_result') {
    yield result(payload.toolCallId, payload.content, timestamp, payload, payload.success !== true);
  } else if (payload.type === 'user' || payload.type === 'assistant') {
    yield { role: payload.type, content: payload.content, model: payload.model, timestamp };
  } else yield row;
}

function* augment(row: RecordData) {
  yield { type: 'session', id: row.sessionId, model: object(row.agentState).modelId };
  for (const turn of items(row.chatHistory)) {
    if (turn.completed !== true) continue;
    const exchange = object(turn.exchange);
    const timestamp = turn.finishedAt;
    let prompt = exchange.request_message;
    for (const node of items(exchange.request_nodes)) {
      const value = object(node.tool_result_node);
      if (value.tool_use_id) yield result(value.tool_use_id, value.content, timestamp, value);
      prompt ??= object(node.text_node).content;
    }
    if (prompt) yield { role: 'user', content: prompt, timestamp };
    for (const node of items(exchange.response_nodes)) {
      const tool = object(node.tool_use);
      if (tool.tool_use_id) yield call(tool.tool_use_id, tool.tool_name, tool.input_json, tool.started_at_ms ?? timestamp, exchange.model_id);
    }
  }
}

function* codebuff(row: RecordData) {
  if (row.variant === 'user') {
    yield { role: 'user', id: row.id, timestamp: row.timestamp, content: row.content };
    return;
  }
  if (row.variant !== 'ai' && row.role !== 'assistant') { yield row; return; }
  if (Array.isArray(row.blocks)) {
    for (const block of items(row.blocks)) {
      if (block.type !== 'tool' || block.toolName !== 'skill' || typeof block.toolCallId !== 'string' || failed(block) || partial(block)) continue;
      // The CLI serializes the structured skill result as YAML in its display block.
      if (typeof block.output !== 'string') continue;
      let output: RecordData;
      try { output = object(Bun.YAML.parse(block.output)); }
      catch (error) { if (error instanceof SyntaxError) continue; throw error; }
      if (output.name !== object(block.input).name || failed(row)) continue;
      yield skill(output, row.timestamp, block.toolCallId);
    }
    return;
  }
  const state = object(object(object(row.metadata).runState).sessionState);
  const history = object(state.mainAgentState).messageHistory;
  if (!Array.isArray(history)) { yield row; return; }
  // Older snapshots repeat the entire history. Deduplicate both halves by the original call id.
  for (const message of items(history)) {
    for (const part of items(message.content)) {
      if (message.role === 'assistant' && part.type === 'tool-call' && typeof part.toolCallId === 'string') {
        yield { ...call(part.toolCallId, part.toolName, part.input, message.sentAt ?? row.timestamp), id: `call:${part.toolCallId}` };
      } else if (message.role === 'tool' && part.type === 'json' && typeof message.toolCallId === 'string') {
        const value = object(part.value);
        yield { ...result(message.toolCallId, value.content, message.sentAt ?? row.timestamp, value, failed(message)), id: `result:${message.toolCallId}` };
      }
    }
  }
}

function amp(row: RecordData) {
  const usage = object(row.usage);
  const timestamp = row.timestamp ?? object(row.meta).sentAt ?? usage.timestamp;
  if (row.role !== 'user' && row.role !== 'assistant') return row;
  if (!Array.isArray(row.content) || (row.messageId == null && usage.timestamp == null && object(row.meta).sentAt == null
    && !row.content.some(block => block?.run || block?.complete != null))) return row;
  const content = row.content.map(block => {
    if (block?.type === 'tool_use' && (block.complete === false || block.input?.read_range != null)) return null;
    if (block?.type !== 'tool_result' || !block.run) return block;
    const run = object(block.run);
    const value = object(run.result);
    return {
      type: 'tool_result', tool_use_id: block.toolUseID, content: value.output ?? value.content ?? run.result,
      is_error: run.status !== 'done' || failed(run) || failed(value) || failed(block), exitCode: value.exitCode,
      truncated: partial(run) || partial(value) || partial(block),
    };
  });
  return { ...row, content, timestamp, model: row.model ?? usage.model };
}

export function* expandRecord(agent: string, row: RecordData): Generator<RecordData> {
  switch (agent) {
    case 'copilot': yield copilot(row); return;
    case 'mcode': {
      if ((row.type === 'exec.completed' || row.type === 'exec.result') && object(row.result).usage) {
        yield { role: 'assistant', sessionId: row.sessionId, timestamp: row.timestamp, model: object(row.result).model };
        return;
      }
      break;
    }
    case 'kimi': yield kimi(row); return;
    case 'grok': case 'devin-desktop': yield* acp(row); return;
    case 'devin-cli': {
      if (row.kind !== 'node') break;
      const message = object(object(row.node).message);
      const meta = object(message.metadata);
      yield { ...message, timestamp: meta.created_at ?? row.at, model: meta.generation_model ?? message.model };
      return;
    }
    case 'dsh': yield* dsh(row); return;
    case 'muse': {
      if (!Array.isArray(row.children) || !row.children.some(child => typeof child?.record_json === 'string')) {
        yield* muse(row);
        return;
      }
      for (const child of items(row.children)) {
        if (typeof child.record_json !== 'string') continue;
        let record: unknown;
        try { record = JSON.parse(child.record_json); }
        catch (error) { if (error instanceof SyntaxError) continue; throw error; }
        yield* muse(object(record));
      }
      return;
    }
    case 'kiro': yield* kiro(row); return;
    case 'augment': if (Array.isArray(row.chatHistory)) { yield* augment(row); return; } break;
    case 'codebuff': case 'freebuff': yield* codebuff(row); return;
    case 'amp': yield amp(row); return;
    case 'jcode': {
      if (!Array.isArray(row.append_messages)) break;
      const meta = object(row.meta);
      for (const message of items(row.append_messages)) {
        yield { ...message, cwd: meta.working_dir, model: message.model ?? meta.model, usage: message.token_usage };
      }
      return;
    }
    case 'junie': {
      if (row.kind === 'UserPromptEvent' && row.delivery !== 'Failed') {
        yield { role: 'user', id: row.requestId, timestamp: row.timestampMs, content: row.presentablePrompt ?? row.prompt };
        return;
      }
      // ViewFilesBlockUpdatedEvent only lists paths, not the contents supplied to the model.
      const block = object(object(row.event).agentEvent);
      if (block.kind === 'LlmResponseMetadataEvent') {
        for (const usage of items(block.modelUsage)) yield { role: 'assistant', timestamp: row.timestampMs, model: usage.model, usage };
        return;
      }
      break;
    }
    case 'cline': case 'roocode': case 'kilocode': {
      // A say/tool card's content can be just the absolute path. Only API history proves the read.
      if (row.type === 'say' && !row.partial && (row.say === 'user_feedback' || row.say === 'text')) {
        yield { role: row.say === 'user_feedback' ? 'user' : 'assistant', content: row.text, timestamp: row.ts };
        return;
      }
      break;
    }
  }
  yield row;
}

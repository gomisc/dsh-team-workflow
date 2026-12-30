#!/usr/bin/env node
// Behaviour tests for the team delegation tool (subagent-tool.js) against a
// stub Cordis context: no DSH runtime is started.
import assert from 'node:assert/strict';
import { Config, apply, inject } from '../subagent-tool.js';
import { DELEGATABLE_ROLES } from '../lib/route.js';

const DEFAULT_PROVIDER = {
  name: 'spawn',
  capabilities: { agentOptions: true, agentPreset: true, depthLimit: true },
  continuable: true,
  inheritsParentContext: false,
};

function createStub({ routeFor, provider = DEFAULT_PROVIDER, maxDepthResult = 1, withService = true, llm: llmImpl } = {}) {
  const handlers = new Map();
  const state = {
    definition: undefined,
    registrations: 0,
    disposed: 0,
    requests: [],
    routeCalls: [],
    contextSections: [],
    llmCalls: [],
  };
  const subagents = {
    maxActiveSubagents: 12,
    getProvider(name) {
      return name === provider.name ? provider : undefined;
    },
    resolveMaxDepth(configured) {
      return configured === 'provider-managed' ? undefined : maxDepthResult;
    },
    async startActivation(request) {
      state.requests.push(request);
      return { name: 'agent-1' };
    },
  };
  const systemPrompt = {
    getContextOrder(name) {
      return 100;
    },
    context(spec) {
      state.contextSections.push(spec);
      return () => {};
    },
  };
  const services = { systemPrompt };
  if (withService) {
    services.teamWorkflowModels = {
      roleIds: ['team-lead', ...DELEGATABLE_ROLES],
      routeFor(roleId) {
        state.routeCalls.push(roleId);
        return routeFor === undefined ? undefined : routeFor(roleId);
      },
    };
  }
  if (llmImpl !== undefined) {
    services.llm = llmImpl === null ? undefined : {
      async resolveModelInfo(provider, model, signal) {
        state.llmCalls.push({ provider, model, signal });
        if (typeof llmImpl === 'function') return llmImpl(provider, model, signal);
        return { provider, id: model };
      },
    };
  } else {
    // Default stub: the route validation succeeds unless a test overrides it.
    services.llm = {
      async resolveModelInfo(provider, model, signal) {
        state.llmCalls.push({ provider, model, signal });
        return { provider, id: model };
      },
    };
  }
  const ctx = {
    subagents,
    tools: {
      register(definition) {
        state.definition = definition;
        state.registrations += 1;
        return () => {
          state.disposed += 1;
        };
      },
    },
    systemPrompt,
    on(event, handler) {
      if (!handlers.has(event)) handlers.set(event, []);
      handlers.get(event).push(handler);
    },
    effect(fn) {
      return fn();
    },
    logger: { info() {}, warn() {} },
    get(name) {
      return services[name];
    },
  };
  function emit(event, ...args) {
    for (const handler of handlers.get(event) ?? []) handler(...args);
  }
  return { ctx, state, handlers, emit, provider };
}

function makeExec(agent = { id: 'parent' }) {
  return { agent, signal: { throwIfAborted() {} } };
}

const baseArgs = { description: 'Implement task-3', prompt: 'Do the work. Full context here.' };

// ── Injection: the role-model service is optional, systemPrompt is required ─
assert.deepEqual([...inject].sort(), ['subagents', 'systemPrompt', 'tools'], 'inject has no hard teamWorkflowModels dependency');
assert.equal(inject.includes('teamWorkflowModels'), false, 'teamWorkflowModels is resolved through ctx.get');

// ── Default config keeps provider spawn, toolName subagent, defaultPreset team-coder
const defaults = Config({});
assert.equal(defaults.provider, 'spawn');
assert.equal(defaults.toolName, 'subagent');
assert.equal(defaults.defaultPreset, 'team-coder');
assert.equal(defaults.maxDepth, undefined);

// ── Mount: tool registered with the expected schema ───────────────────────
{
  const { ctx, state } = createStub({ routeFor: () => ({ provider: 'provider-a', model: 'team/model-1' }) });
  apply(ctx, Config({}));
  assert.equal(state.registrations, 1, 'tool registered once on mount');
  const definition = state.definition;
  assert.equal(definition.name, 'subagent');
  assert.deepEqual(definition.parameters.properties.agent_preset.enum, [...DELEGATABLE_ROLES], 'agent_preset enum lists delegatable roles');
  assert.deepEqual([...definition.parameters.required].sort(), ['description', 'prompt'], 'description and prompt are required');
  assert.equal('provider' in definition.parameters.properties, false, 'no model arguments exposed');
  assert.equal('model' in definition.parameters.properties, false, 'no model arguments exposed');
  assert.match(definition.description, /Host role settings/, 'description points model selection to the role settings');
  assert.match(definition.guidance.section, /^tool:subagent$/, 'shares the delegation guidance section');
}

// ── Depth context section: ported from dsh-tool-subagent ──────────────────
{
  const { ctx, state } = createStub({ routeFor: () => undefined });
  apply(ctx, Config({}));
  assert.equal(state.contextSections.length, 1, 'one depth context section registered');
  const section = state.contextSections[0];
  assert.equal(section.name, 'tool:subagent:depth');
  assert.equal(section.order, 100);
  const depthAgent = (depth) => ({ options: {}, session: { header: { delegationDepth: depth } } });
  assert.equal(section.text({ agent: undefined }), '', 'no agent → no text');
  assert.equal(section.text({ agent: depthAgent(0) }), '', 'root depth 0 with cap 1 → no text');
  const capped = section.text({ agent: depthAgent(1) });
  assert.match(capped, /Delegation depth for `subagent`: current 1, maximum 1, remaining levels 0/);
  assert.match(capped, /Do not call `subagent` at this depth/);
}

// ── Successful delegation: role route → agentOptions, delivery parent ─────
{
  const route = { provider: 'provider-a', model: 'team/model-1' };
  const { ctx, state } = createStub({ routeFor: () => route });
  apply(ctx, Config({}));
  const exec = makeExec();
  const result = await state.definition.execute(baseArgs, exec);
  assert.deepEqual(result, { kind: 'activation', name: 'agent-1' });
  assert.equal(state.requests.length, 1);
  const request = state.requests[0];
  assert.equal(request.provider, 'spawn');
  assert.equal(request.label, 'Implement task-3');
  assert.deepEqual(request.prompt, [{ type: 'text', text: 'Do the work. Full context here.' }]);
  assert.equal(request.parent, exec.agent);
  assert.equal(request.agentPreset, 'team-coder', 'default preset used when agent_preset is omitted');
  assert.deepEqual(request.agentOptions, route, 'role route passed as agentOptions');
  assert.equal(request.maxDepth, 1, 'depth from resolveMaxDepth');
  assert.equal(request.signal, exec.signal);
  assert.equal(request.delivery, 'parent');
  assert.equal('name' in request, false, 'name omitted when the call does not pass one');
  assert.deepEqual(state.routeCalls, ['team-coder']);
  assert.deepEqual(state.llmCalls, [{ provider: 'provider-a', model: 'team/model-1', signal: exec.signal }], 'route validated through llm.resolveModelInfo before startActivation');
}

// ── Route validation: llm rejects an unknown route → tool error, no child ─
{
  const route = { provider: 'provider-x', model: 'missing-model' };
  const { ctx, state } = createStub({
    routeFor: () => route,
    llm: async () => {
      throw new Error('model "missing-model" is not registered for provider "provider-x"');
    },
  });
  apply(ctx, Config({}));
  await assert.rejects(
    state.definition.execute(baseArgs, makeExec()),
    /role "team-coder".*provider-x\/missing-model/,
    'unknown route fails with a readable error naming the role and route',
  );
  assert.equal(state.requests.length, 0, 'no activation started for an unavailable route');
  assert.equal(state.llmCalls.length, 1, 'llm validation attempted once');
}

// ── Route validation: missing llm service → validation skipped ───────────
{
  const route = { provider: 'provider-a', model: 'team/model-1' };
  const { ctx, state } = createStub({ routeFor: () => route, llm: null });
  apply(ctx, Config({}));
  const result = await state.definition.execute(baseArgs, makeExec());
  assert.deepEqual(result, { kind: 'activation', name: 'agent-1' }, 'delegation proceeds without the llm service');
  assert.deepEqual(state.requests[0].agentOptions, route, 'route still passed when llm is absent');
  assert.equal(state.llmCalls.length, 0, 'no llm call when the service is absent');
}

// ── Empty route: llm is not consulted ────────────────────────────────────
{
  const { ctx, state } = createStub({ routeFor: () => undefined });
  apply(ctx, Config({}));
  await state.definition.execute(baseArgs, makeExec());
  assert.equal(state.llmCalls.length, 0, 'no route → no llm validation');
}

// ── Explicit role and child name ──────────────────────────────────────────
{
  const route = { provider: 'provider-b', model: 'team/model-2' };
  const { ctx, state } = createStub({ routeFor: () => route });
  apply(ctx, Config({}));
  const result = await state.definition.execute(
    { ...baseArgs, agent_preset: 'egm-design', name: 'reviewer' },
    makeExec(),
  );
  assert.deepEqual(result, { kind: 'activation', name: 'agent-1' });
  const request = state.requests[0];
  assert.equal(request.agentPreset, 'egm-design');
  assert.equal(request.name, 'reviewer');
  assert.deepEqual(request.agentOptions, route);
  assert.deepEqual(state.routeCalls, ['egm-design']);
}

// ── Empty route: no agentOptions property at all ──────────────────────────
{
  const { ctx, state } = createStub({ routeFor: () => undefined });
  apply(ctx, Config({}));
  await state.definition.execute({ ...baseArgs, agent_preset: 'team-explorer' }, makeExec());
  const request = state.requests[0];
  assert.equal('agentOptions' in request, false, 'empty route leaves agentOptions unset');
  assert.equal(request.agentPreset, 'team-explorer');
}

// ── Missing teamWorkflowModels service: role inherits the parent model ────
{
  const { ctx, state } = createStub({ withService: false });
  apply(ctx, Config({}));
  const result = await state.definition.execute(baseArgs, makeExec());
  assert.deepEqual(result, { kind: 'activation', name: 'agent-1' }, 'delegation still works without the settings service');
  assert.equal(state.requests.length, 1);
  assert.equal('agentOptions' in state.requests[0], false, 'no service → no agentOptions');
  assert.equal(state.requests[0].agentPreset, 'team-coder');
}

// ── 'provider-managed' maxDepth: no maxDepth in the request or context ────
{
  const { ctx, state } = createStub({ routeFor: () => undefined });
  apply(ctx, Config({ maxDepth: 'provider-managed' }));
  await state.definition.execute(baseArgs, makeExec());
  assert.equal('maxDepth' in state.requests[0], false, 'provider-managed maxDepth is omitted from the request');
  const section = state.contextSections[0];
  assert.equal(section.text({ agent: { options: {}, session: { header: { delegationDepth: 5 } } } }), '', 'no cap → no depth text');
}

// ── Unknown preset rejects ────────────────────────────────────────────────
{
  const { ctx, state } = createStub({ routeFor: () => undefined });
  apply(ctx, Config({}));
  await assert.rejects(
    state.definition.execute({ ...baseArgs, agent_preset: 'not-a-role' }, makeExec()),
    (error) => error !== undefined && /agent_preset|INVALID_ARGS/i.test(`${error.name}: ${error.message}`),
    'unknown agent_preset rejects',
  );
  await assert.rejects(
    state.definition.execute({ ...baseArgs, agent_preset: 'team-lead' }, makeExec()),
    /agent_preset|INVALID_ARGS/i,
    'team-lead cannot be delegated to',
  );
  assert.equal(state.requests.length, 0, 'no activation started for an unknown preset');
}

// ── routeFor error surfaces as tool error, no activation ─────────────────
{
  const { ctx, state } = createStub({
    routeFor: () => {
      throw new Error('role "team-coder": model route "broken" must have the form "provider/model"');
    },
  });
  apply(ctx, Config({}));
  await assert.rejects(
    state.definition.execute(baseArgs, makeExec()),
    /role "team-coder".*provider\/model/,
    'malformed Host setting fails the call',
  );
  assert.equal(state.requests.length, 0, 'no activation started when routeFor throws');
}

// ── Missing calling agent rejects ─────────────────────────────────────────
{
  const { ctx, state } = createStub({ routeFor: () => undefined });
  apply(ctx, Config({}));
  await assert.rejects(
    state.definition.execute(baseArgs, { agent: undefined, signal: { throwIfAborted() {} } }),
    (error) => error.name === 'ToolContextUnavailableError' && /calling agent/.test(error.message),
    'execute without exec.agent rejects with ToolContextUnavailableError',
  );
}

// ── Invalid defaultPreset is rejected at load ─────────────────────────────
{
  const { ctx } = createStub();
  assert.throws(() => apply(ctx, Config({ defaultPreset: 'team-lead' })), /defaultPreset/, 'invalid defaultPreset fails at load');
}

// ── Provider lifecycle: removed tool unregisters, re-added remounts ───────
{
  const { ctx, state, emit } = createStub({ routeFor: () => undefined });
  apply(ctx, Config({}));
  assert.equal(state.registrations, 1);
  emit('subagent/provider-removed', 'spawn');
  assert.equal(state.disposed, 1, 'provider removal disposes the tool registration');
  const section = state.contextSections[0];
  assert.equal(
    section.text({ agent: { options: {}, session: { header: { delegationDepth: 1 } } } }),
    '',
    'no mounted tool → no depth text',
  );
  emit('subagent/provider-added', DEFAULT_PROVIDER);
  assert.equal(state.registrations, 2, 'provider re-add remounts the tool');
  assert.equal(state.disposed, 1);
}

// ── Unsuitable provider fails loud ────────────────────────────────────────
{
  const { ctx } = createStub({
    provider: {
      name: 'spawn',
      capabilities: { agentOptions: true, agentPreset: false, depthLimit: true },
      continuable: true,
      inheritsParentContext: false,
    },
  });
  assert.throws(() => apply(ctx, Config({})), /agent preset selection/, 'provider without agentPreset capability fails');
}
{
  const { ctx } = createStub({
    provider: {
      name: 'spawn',
      capabilities: { agentOptions: false, agentPreset: true, depthLimit: true },
      continuable: true,
      inheritsParentContext: false,
    },
  });
  assert.throws(() => apply(ctx, Config({})), /agentOptions/, 'provider without agentOptions capability fails');
}

// ── Missing provider waits for it to appear ───────────────────────────────
{
  const { ctx, state, emit } = createStub({ routeFor: () => undefined, provider: { name: 'other' } });
  apply(ctx, Config({}));
  assert.equal(state.registrations, 0, 'no tool while the configured provider is absent');
  emit('subagent/provider-added', DEFAULT_PROVIDER);
  assert.equal(state.registrations, 1, 'tool mounts when the provider appears');
}

console.log('OK: team subagent tool behaviour');
console.log('checked: inject, schema, depth context, default/explicit preset, role route → agentOptions, optional service, empty route, unknown preset, routeFor error, provider lifecycle, capability checks');

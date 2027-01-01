#!/usr/bin/env node
// Behaviour tests for the Host settings plugin (index.js) against a stub
// Cordis context: no DSH runtime is started.
import assert from 'node:assert/strict';
import { Config, apply } from '../index.js';
import { DELEGATABLE_ROLES, ROLE_KEYS, parseModelRoute } from '../lib/route.js';

const FLASH_TEXT = 'provider-a/team/model-1';
const FLASH_ROUTE = { provider: 'provider-a', model: 'team/model-1' };
const GLM_TEXT = 'provider-b/team/model-2';
const GLM_ROUTE = { provider: 'provider-b', model: 'team/model-2' };

// ── Config: every field is volatile and has the documented default ────────
{
  const schema = Config({});
  assert.deepEqual(Object.keys(schema), ['enabled', ...Object.values(ROLE_KEYS)], 'enabled plus thirteen role fields');
  assert.equal(schema.enabled.get(), true, 'enabled defaults to true');
  for (const field of Object.values(ROLE_KEYS)) {
    assert.equal(schema[field].get(), '', `${field} defaults to empty`);
    assert.equal(Config.dict[field].meta.volatile, true, `${field} is volatile`);
  }
  assert.equal(Config.dict.enabled.meta.volatile, true, 'enabled is volatile');
  for (const field of ['enabled', ...Object.values(ROLE_KEYS)]) {
    assert.equal(typeof Config.dict[field].meta.description, 'string', `${field} has an English description`);
    assert.ok(Config.dict[field].meta.description.length > 10);
  }
  assert.match(Config.dict.teamLead.meta.description, /provider\/model-id/, 'description points at the model catalog placeholder route');
}

function createHostStub({ presets, llm: llmImpl } = {}) {
  const handlers = new Map();
  const state = { service: undefined, provided: [], warnings: [], selections: [], llmCalls: [] };
  const services = {};
  if (presets !== undefined) services.agentPresets = presets;
  if (llmImpl !== null) {
    services.llm = {
      async resolveModelInfo(provider, model, signal) {
        state.llmCalls.push({ provider, model, signal });
        if (llmImpl !== undefined) return llmImpl(provider, model, signal);
        return { provider, id: model, name: model };
      },
    };
  }
  const ctx = {
    inject(deps, callback) {
      const names = Array.isArray(deps) ? deps : Object.keys(deps ?? {});
      if (names.some((name) => name !== 'dshGo' && services[name] === undefined)) return () => {};
      if (names.includes('dshGo') && services.dshGo === undefined) return () => {};
      callback({ ...ctx, ...(services.dshGo === undefined ? {} : { dshGo: services.dshGo }) });
      return () => {};
    },
    provide(name, value) {
      state.provided.push(name);
      if (name === 'teamWorkflowModels') state.service = value;
      return () => {};
    },
    on(event, handler) {
      if (!handlers.has(event)) handlers.set(event, []);
      handlers.get(event).push(handler);
    },
    get(name) {
      return services[name];
    },
    logger: {
      info() {},
      warn(...args) {
        state.warnings.push(args.map(String).join(' '));
      },
    },
  };
  async function emit(event, ...args) {
    for (const handler of handlers.get(event) ?? []) await handler(...args);
  }
  return { ctx, state, emit };
}

function makeAgent(state, { current, select } = {}) {
  return {
    id: 'agent-1',
    ctx: { agentCtx: true },
    model: {
      current() {
        return current;
      },
      select(selection) {
        if (select !== undefined) return select(selection);
        state.selections.push(selection);
      },
    },
  };
}

// ── Service: provided with all roles and live route parsing ───────────────
{
  const { ctx, state } = createHostStub();
  apply(ctx, Config({ teamCoder: FLASH_TEXT, egmDesign: '  provider-b / team/model-2 ' }));
  assert.deepEqual(state.provided, ['teamWorkflowModels']);
  assert.equal(state.service.roleIds.length, 13, 'service exposes all 13 role ids');
  assert.ok(state.service.roleIds.includes('team-lead'));
  assert.ok(state.service.roleIds.includes('sdd-architect'));
  assert.ok(state.service.roleIds.includes('code-reviewer'));
  assert.ok(state.service.roleIds.includes('qa'));
  assert.deepEqual(state.service.routeFor('team-coder'), FLASH_ROUTE);
  assert.deepEqual(state.service.routeFor('egm-design'), { provider: 'provider-b', model: 'team/model-2' });
  assert.equal(state.service.routeFor('team-lead'), undefined, 'empty role field means no override');
  assert.equal(state.service.routeFor('egm-style'), undefined);
}

// ── Disabled setting: no routes at all ────────────────────────────────────
{
  const { ctx, state } = createHostStub();
  apply(ctx, Config({ enabled: false, teamCoder: FLASH_TEXT }));
  assert.equal(state.service.routeFor('team-coder'), undefined, 'disabled plugin ignores configured routes');
}

// ── Malformed route names the role in the error ───────────────────────────
{
  const { ctx, state } = createHostStub();
  apply(ctx, Config({ egmDesign: 'not-a-route' }));
  assert.throws(() => state.service.routeFor('egm-design'), (error) => {
    assert.match(error.message, /role "egm-design"/);
    assert.match(error.message, /provider\/model/);
    return true;
  });
}

// ── Unknown role rejects ──────────────────────────────────────────────────
{
  const { ctx, state } = createHostStub();
  apply(ctx, Config({}));
  assert.throws(() => state.service.routeFor('no-such-role'), /unknown role "no-such-role"/);
}

// ── agent/created: team-lead startup validates and selects the route ──────
{
  const { ctx, state, emit } = createHostStub({ presets: { composedPreset: () => 'team-lead' } });
  apply(ctx, Config({ teamLead: FLASH_TEXT }));
  await emit('agent/created', { agent: makeAgent(state), source: 'startup' });
  assert.deepEqual(state.llmCalls, [{ provider: 'provider-a', model: 'team/model-1', signal: undefined }], 'route validated through llm.resolveModelInfo');
  assert.deepEqual(state.selections, [FLASH_ROUTE], 'no reasoningEffort when the current route differs');
  assert.equal(state.warnings.length, 0);
}

// ── agent/created: same route keeps the selected reasoning effort ─────────
{
  const { ctx, state, emit } = createHostStub({ presets: { composedPreset: () => 'team-lead' } });
  apply(ctx, Config({ teamLead: FLASH_TEXT }));
  const agent = makeAgent(state, { current: { provider: 'provider-a', model: 'team/model-1', reasoningEffort: 'low' } });
  await emit('agent/created', { agent, source: 'startup' });
  assert.deepEqual(state.selections, [{ provider: 'provider-a', model: 'team/model-1', reasoningEffort: 'low' }], 'effort is preserved for the same route');
}

// ── agent/created: switching the route drops the old effort ───────────────
{
  const { ctx, state, emit } = createHostStub({ presets: { composedPreset: () => 'team-lead' } });
  apply(ctx, Config({ teamLead: FLASH_TEXT }));
  const agent = makeAgent(state, { current: { provider: 'provider-b', model: 'team/model-2', reasoningEffort: 'low' } });
  await emit('agent/created', { agent, source: 'startup' });
  assert.deepEqual(state.selections, [FLASH_ROUTE], 'route change clears reasoningEffort');
}

// ── agent/created: unknown route (llm rejects) → warn, no select ──────────
{
  const { ctx, state, emit } = createHostStub({
    presets: { composedPreset: () => 'team-lead' },
    llm: async () => {
      throw new Error('LLM provider "provider-a" is not registered');
    },
  });
  apply(ctx, Config({ teamLead: FLASH_TEXT }));
  await emit('agent/created', { agent: makeAgent(state), source: 'startup' });
  assert.equal(state.llmCalls.length, 1, 'route validation attempted');
  assert.equal(state.selections.length, 0, 'invalid route is not selected');
  assert.equal(state.warnings.length, 1);
  assert.match(state.warnings[0], /not registered/);
}

// ── agent/created: missing llm service → warn, no select ──────────────────
{
  const { ctx, state, emit } = createHostStub({ presets: { composedPreset: () => 'team-lead' }, llm: null });
  apply(ctx, Config({ teamLead: FLASH_TEXT }));
  await emit('agent/created', { agent: makeAgent(state), source: 'startup' });
  assert.equal(state.selections.length, 0, 'no llm service → no select');
  assert.equal(state.warnings.length, 1);
  assert.match(state.warnings[0], /`llm` service is unavailable/);
}

// ── agent/created: resume and other presets are left alone ────────────────
{
  const { ctx, state, emit } = createHostStub({ presets: { composedPreset: () => 'team-lead' } });
  apply(ctx, Config({ teamLead: FLASH_TEXT }));
  await emit('agent/created', { agent: makeAgent(state), source: 'resume' });
  assert.equal(state.selections.length, 0, 'resume does not reselect the model');
  assert.equal(state.llmCalls.length, 0, 'resume does not validate a route');
}
{
  const { ctx, state, emit } = createHostStub({ presets: { composedPreset: () => 'team-coder' } });
  apply(ctx, Config({ teamLead: FLASH_TEXT, teamCoder: GLM_TEXT }));
  await emit('agent/created', { agent: makeAgent(state), source: 'startup' });
  assert.equal(state.selections.length, 0, 'non-lead presets are not selected here');
  assert.equal(state.llmCalls.length, 0);
}

// ── agent/created: empty lead route and missing preset service are safe ───
{
  const { ctx, state, emit } = createHostStub({ presets: { composedPreset: () => 'team-lead' } });
  apply(ctx, Config({}));
  await emit('agent/created', { agent: makeAgent(state), source: 'startup' });
  assert.equal(state.selections.length, 0, 'empty lead route leaves the default model');
  assert.equal(state.llmCalls.length, 0, 'empty route is not validated');
}
{
  const { ctx, state, emit } = createHostStub();
  apply(ctx, Config({ teamLead: FLASH_TEXT }));
  await emit('agent/created', { agent: makeAgent(state), source: 'startup' });
  assert.equal(state.selections.length, 0, 'no preset service means no override');
  assert.equal(state.warnings.length, 0, 'missing preset service is not an error');
  assert.equal(state.llmCalls.length, 0);
}

// ── agent/created: a malformed route warns instead of throwing ────────────
{
  const { ctx, state, emit } = createHostStub({ presets: { composedPreset: () => 'team-lead' } });
  apply(ctx, Config({ teamLead: 'broken' }));
  await emit('agent/created', { agent: makeAgent(state), source: 'startup' });
  assert.equal(state.selections.length, 0);
  assert.equal(state.llmCalls.length, 0, 'malformed route never reaches llm');
  assert.equal(state.warnings.length, 1, 'one warning logged');
  assert.match(state.warnings[0], /team-lead model route/);
  assert.match(state.warnings[0], /role "team-lead"/);
}

// ── agent/created: a throwing model.select warns instead of throwing ──────
{
  const { ctx, state, emit } = createHostStub({ presets: { composedPreset: () => 'team-lead' } });
  apply(ctx, Config({ teamLead: FLASH_TEXT }));
  const agent = makeAgent(state, {
    select: () => {
      throw new Error('select failed');
    },
  });
  await emit('agent/created', { agent, source: 'startup' });
  assert.equal(state.warnings.length, 1);
  assert.match(state.warnings[0], /select failed/);
}

// ── Round trip: parseModelRoute agrees with routeFor on trimming ──────────
{
  assert.deepEqual(parseModelRoute(' provider-a / team/model-1 '), { ok: true, route: FLASH_ROUTE });
  assert.deepEqual(parseModelRoute('provider-b/team/model-2'), { ok: true, route: GLM_ROUTE });
  assert.equal(DELEGATABLE_ROLES.includes('team-lead'), false);
}

console.log('OK: team-workflow-models Host settings behaviour');
console.log('checked: volatile Config defaults, service routes, disabled mode, malformed/unknown role errors, async agent/created validation/effort/selection and warning containment');

#!/usr/bin/env node
// Behaviour tests for the DSH Go native role-model panel in index.js against
// stub `dshGo`, `settings` and `llm` services: no DSH runtime is started.
import assert from 'node:assert/strict';
import { Config, apply } from '../index.js';
import { ROLE_KEYS } from '../lib/route.js';

const FLASH_TEXT = 'provider-a/team/model-1';
const GLM_TEXT = 'provider-b/team/model-2';
const NS = 'team-workflow-models';

function createHost({ config = {}, llm, settings } = {}) {
  const state = { panels: new Map(), updates: [], warnings: [], described: { ...config } };
  const settingsStub = settings ?? {
    describe() {
      return [{ ns: NS, value: { enabled: true, ...state.described } }];
    },
    async update(ns, patch) {
      state.updates.push({ ns, patch });
      Object.assign(state.described, patch);
    },
  };
  const services = {};
  if (llm !== null) services.llm = llm;
  if (settings !== null) services.settings = settingsStub;
  const ctx = {
    provide() {},
    on() {},
    get(name) {
      return services[name];
    },
    logger: {
      warn(...args) {
        state.warnings.push(args.map(String).join(' '));
      },
    },
    inject(deps, callback) {
      const names = Array.isArray(deps) ? deps : Object.keys(deps ?? {});
      if (!names.includes('dshGo')) return () => {};
      const child = {
        ...ctx,
        dshGo: {
          panel(id, def) {
            state.panels.set(id, def);
            return () => {};
          },
        },
      };
      callback(child);
      return () => {};
    },
  };
  apply(ctx, Config(config));
  return { state, panel: state.panels.get('role-models') };
}

const CATALOG = {
  providers: [
    { id: 'provider-a', name: 'Provider A' },
    { id: 'provider-b', name: 'Provider B' },
    { id: 'provider-c', name: 'Provider C' },
  ],
  models: {
    'provider-a': [
      { id: 'team/model-1', name: 'Model One' },
      { id: 'team/model-2', name: 'Model Two' },
    ],
    'provider-b': [{ id: 'team/model-2', name: 'Model Two (B)' }],
    'provider-c': [{ id: 'model-3', name: 'Model Three' }],
  },
};

function catalogLlm() {
  return {
    listProviders() {
      return CATALOG.providers;
    },
    async listModels(provider) {
      return CATALOG.models[provider] ?? [];
    },
  };
}

function collectOptions(view) {
  return view.children.filter((child) => child?.type === 'options');
}

// ── view: v2 stack with one bound options control per role ─────────────────
{
  const { panel } = createHost({ llm: catalogLlm(), config: { teamCoder: FLASH_TEXT } });
  assert.ok(panel, 'panel("role-models") is registered');
  const view = panel.view({}, { locale: 'ru' });
  assert.equal(view.v, 2, 'view version is 2');
  assert.equal(view.type, 'stack');
  assert.equal(view.title, 'Модели агентов');
  const options = collectOptions(view);
  assert.equal(options.length, 13, 'one options control per role');
  const fields = Object.values(ROLE_KEYS);
  options.forEach((node, index) => {
    const field = fields[index];
    assert.equal(node.id, `set-${field}`, `action id for ${field}`);
    assert.deepEqual(node.selected, { $: `data.r_${field}` }, `selected binding for ${field}`);
    assert.deepEqual(node.options, { $: `data.o_${field}` }, `options binding for ${field}`);
    assert.match(node.id, /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/, 'actionId pattern');
  });
  const labels = view.children.filter((child) => child?.type === 'text' && typeof child.text === 'string').map((child) => child.text);
  assert.equal(labels.length, 13, 'one bold role label per role');
  assert.ok(labels.includes('Ведущий') && labels.includes('Кодер') && labels.includes('EGM · дизайн'));
  assert.ok(labels.includes('SDD-архитектор') && labels.includes('Код-ревьюер') && labels.includes('QA'));
  const titleZh = panel.view({}, { locale: 'zh-CN' }).title;
  const titleEn = panel.view({}, { locale: 'en-US' }).title;
  assert.equal(titleZh, '智能体模型');
  assert.equal(titleEn, 'Agent models');
}

// ── data: current routes and live catalog options (flat r_/o_ keys) ───────
{
  const { panel } = createHost({
    llm: catalogLlm(),
    config: { teamCoder: FLASH_TEXT, egmDesign: 'provider-a/custom/not-in-catalog' },
  });
  const emitted = [];
  const cancel = await panel.data({}, (data) => emitted.push(data), { locale: 'ru' });
  assert.equal(typeof cancel, 'function', 'data returns a cancel function');
  assert.equal(emitted.length, 1);
  const data = emitted[0];
  for (const field of Object.values(ROLE_KEYS)) {
    assert.equal(typeof data[`r_${field}`], 'string', `r_${field} is a string`);
    assert.ok(Array.isArray(data[`o_${field}`]), `o_${field} is an array`);
    assert.ok(data[`o_${field}`].length <= 8, `o_${field} fits the 8-option view limit`);
    assert.deepEqual(data[`o_${field}`][0], { label: 'Наследовать', value: '' }, 'first option inherits');
  }
  assert.equal(data.r_teamCoder, FLASH_TEXT, 'current route is read from settings');
  assert.equal(data.r_teamLead, '', 'unset role is empty');
  assert.ok(data.o_teamCoder.some((option) => option.value === FLASH_TEXT));
  assert.ok(data.o_teamCoder.some((option) => option.value === GLM_TEXT));
  assert.ok(data.o_teamCoder.some((option) => option.value === 'provider-c/model-3'));
  assert.ok(data.o_egmDesign.some((option) => option.value === 'provider-a/custom/not-in-catalog'), 'current route outside the catalog stays selectable');
  assert.match(data.hint, /Наследовать/);
}

// ── data: catalog cap and duplicate model names ───────────────────────────
{
  const many = Array.from({ length: 12 }, (_, index) => ({ id: `model-${index}`, name: `Model ${index}` }));
  const llm = { listProviders: () => [{ id: 'p' }], listModels: async () => many };
  const { panel } = createHost({ llm });
  const emitted = [];
  await panel.data({}, (data) => emitted.push(data), { locale: 'en' });
  const options = emitted[0].o_teamCoder;
  assert.equal(options.length, 8, 'inherit plus seven models at most');
  assert.equal(options[0].value, '');
  assert.equal(options[1].value, 'p/model-0');
}

// ── data: no llm service → inherit only, soft hint ────────────────────────
{
  const { panel } = createHost({ llm: null });
  const emitted = [];
  await panel.data({}, (data) => emitted.push(data), { locale: 'ru' });
  const data = emitted[0];
  assert.deepEqual(data.o_teamCoder, [{ label: 'Наследовать', value: '' }]);
  assert.match(data.hint, /Каталог моделей недоступен/);
}
{
  const { panel } = createHost({
    llm: {
      listProviders: () => [{ id: 'p' }],
      listModels: async () => {
        throw new Error('catalog failed');
      },
    },
  });
  const emitted = [];
  await panel.data({}, (data) => emitted.push(data), { locale: 'en' });
  assert.deepEqual(emitted[0].o_teamCoder, [{ label: 'Inherit', value: '' }]);
  assert.match(emitted[0].hint, /catalog is unavailable/);
}

// ── action: valid route is saved to the profile namespace ─────────────────
{
  const { state, panel } = createHost({ llm: catalogLlm(), config: { teamCoder: FLASH_TEXT } });
  const result = await panel.actions['set-teamCoder']({}, { value: { value: GLM_TEXT }, locale: 'ru' });
  assert.deepEqual(state.updates, [{ ns: NS, patch: { teamCoder: GLM_TEXT } }], 'settings.update gets the right namespace and field');
  assert.equal(result.toast, 'Сохранено');
  assert.equal(result.patch.r_teamCoder, GLM_TEXT, 'patch carries the refreshed route');
  assert.ok(result.patch.o_teamCoder.some((option) => option.value === GLM_TEXT));
}

// ── action: string value and inherit (empty) value ────────────────────────
{
  const { state, panel } = createHost({ llm: catalogLlm(), config: { teamCoder: GLM_TEXT } });
  const saved = await panel.actions['set-teamCoder']({}, { value: GLM_TEXT, locale: 'en' });
  assert.deepEqual(state.updates, [{ ns: NS, patch: { teamCoder: GLM_TEXT } }], 'plain string event.value is accepted');
  assert.equal(saved.toast, 'Saved');
  const cleared = await panel.actions['set-teamCoder']({}, { value: { value: '' }, locale: 'ru' });
  assert.deepEqual(state.updates[1], { ns: NS, patch: { teamCoder: '' } }, 'empty value clears the override');
  assert.equal(cleared.patch.r_teamCoder, '');
}

// ── action: malformed route is rejected without a write ───────────────────
{
  const { state, panel } = createHost({ llm: catalogLlm(), config: { teamCoder: FLASH_TEXT } });
  for (const bad of ['broken', 'only-provider/', '/only-model', 42]) {
    const result = await panel.actions['set-teamCoder']({}, { value: { value: bad }, locale: 'ru' });
    assert.equal(result.toast, 'Нужен маршрут «провайдер/модель»', `rejects ${JSON.stringify(bad)}`);
    assert.equal(result.patch, undefined, 'no patch on invalid input');
  }
  assert.equal(state.updates.length, 0, 'invalid routes never reach settings.update');
}

// ── action: missing settings or failing update → soft toast ───────────────
{
  const { panel } = createHost({ llm: catalogLlm(), settings: null });
  const result = await panel.actions['set-teamCoder']({}, { value: { value: GLM_TEXT }, locale: 'ru' });
  assert.equal(result.toast, 'Настройки недоступны');
}
{
  const failing = {
    describe: () => [{ ns: NS, value: {} }],
    update: async () => {
      throw new Error('disk full');
    },
  };
  const { state, panel } = createHost({ llm: catalogLlm(), settings: failing });
  const result = await panel.actions['set-teamCoder']({}, { value: { value: GLM_TEXT }, locale: 'en' });
  assert.equal(result.toast, 'Could not save');
  assert.equal(state.warnings.length, 1);
  assert.match(state.warnings[0], /disk full/);
}

// ── all thirteen role actions exist ────────────────────────────────────────
{
  const { panel } = createHost({ llm: catalogLlm() });
  for (const field of Object.values(ROLE_KEYS)) {
    assert.equal(typeof panel.actions[`set-${field}`], 'function', `action set-${field}`);
  }
  assert.equal(Object.keys(panel.actions).length, 13);
}

console.log('OK: DSH Go role-models panel behaviour');
console.log('checked: v2 view structure, per-role options/selected bindings, live catalog data with inherit and caps, locale titles, settings.update namespace/field, inherit and string values, invalid route rejection, soft failures');

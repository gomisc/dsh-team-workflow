/**
 * Host settings plugin for per-role model routes of the team-workflow presets.
 *
 * The profile row is `team-workflow-models` (package `dsh-team-workflow`, this
 * module). Every field is `.volatile()`, so a settings edit in the DSH Go UI
 * applies to the next delegation without recomposing the profile. The plugin
 * provides the `teamWorkflowModels` service consumed by ./subagent-tool.js and
 * applies the configured lead route when a fresh `team-lead` Agent starts.
 */
import z from '@deepseek-ai/schemastery';
import { ROLE_KEYS, parseModelRoute } from './lib/route.js';

export const name = 'team-workflow-models';

const ROLE_FIELDS = Object.fromEntries(
  Object.entries(ROLE_KEYS).map(([roleId, field]) => [
    field,
    z
      .string()
      .default('')
      .volatile()
      .description(
        `Model route for the "${roleId}" role, as "provider/model-id" (take the exact route from the model catalog, e.g. Settings › Models in DSH Go or the llm providers). Empty keeps the role's default model inheritance.`,
      ),
  ]),
);

export const Config = z.object({
  enabled: z
    .boolean()
    .default(true)
    .volatile()
    .description('When true, the role model routes below are applied. When false, every role keeps its default model inheritance.'),
  ...ROLE_FIELDS,
});

/** Profile entry id of this plugin; the DSH Go panel writes here. */
const SETTINGS_NS = 'team-workflow-models';
/** View options allow at most 8 items: "Inherit" plus 7 catalog models. */
const MAX_OPTIONS = 8;
const CATALOG_TTL_MS = 30000;

const ROLE_TITLES = {
  'team-lead': { ru: 'Ведущий', en: 'Lead', zh: '主控' },
  'sdd-architect': { ru: 'SDD-архитектор', en: 'SDD architect', zh: 'SDD 架构师' },
  'team-coder': { ru: 'Кодер', en: 'Coder', zh: '编码' },
  'team-explorer': { ru: 'Разведчик', en: 'Explorer', zh: '侦察' },
  'code-reviewer': { ru: 'Код-ревьюер', en: 'Code reviewer', zh: '代码审查员' },
  'qa': { ru: 'QA', en: 'QA', zh: 'QA' },
  'egm-zoom-out': { ru: 'EGM · обзор', en: 'EGM · zoom-out', zh: 'EGM · 全局' },
  'egm-comprehension': { ru: 'EGM · понимание', en: 'EGM · comprehension', zh: 'EGM · 理解' },
  'egm-design': { ru: 'EGM · дизайн', en: 'EGM · design', zh: 'EGM · 设计' },
  'egm-structural': { ru: 'EGM · структура', en: 'EGM · structure', zh: 'EGM · 结构' },
  'egm-style': { ru: 'EGM · стиль', en: 'EGM · style', zh: 'EGM · 风格' },
  'egm-implementation-readiness': { ru: 'EGM · готовность', en: 'EGM · readiness', zh: 'EGM · 就绪' },
  'egm-codebase-details': { ru: 'EGM · детали кода', en: 'EGM · code details', zh: 'EGM · 细节' },
};

const TEXTS = {
  ru: {
    title: 'Модели агентов',
    hint: 'Выберите модель для каждой роли. «Наследовать» — модель по умолчанию.',
    noCatalog: 'Каталог моделей недоступен — можно только вернуть наследование.',
    inherit: 'Наследовать',
    saved: 'Сохранено',
    invalid: 'Нужен маршрут «провайдер/модель»',
    noSettings: 'Настройки недоступны',
    failed: 'Не удалось сохранить',
  },
  en: {
    title: 'Agent models',
    hint: 'Pick a model for each role. Inherit keeps the default model.',
    noCatalog: 'Model catalog is unavailable — only inheritance can be restored.',
    inherit: 'Inherit',
    saved: 'Saved',
    invalid: 'Use a provider/model route',
    noSettings: 'Settings unavailable',
    failed: 'Could not save',
  },
  zh: {
    title: '智能体模型',
    hint: '为每个角色选择模型；「继承」使用默认模型。',
    noCatalog: '模型目录不可用，只能恢复继承。',
    inherit: '继承',
    saved: '已保存',
    invalid: '请填写 provider/model 路由',
    noSettings: '设置不可用',
    failed: '保存失败',
  },
};

function localeOf(locale) {
  const value = String(locale ?? '').toLowerCase();
  if (value.startsWith('zh')) return 'zh';
  if (value.startsWith('en')) return 'en';
  return 'ru';
}

function textsFor(locale) {
  return TEXTS[localeOf(locale)];
}

function roleTitle(roleId, locale) {
  const titles = ROLE_TITLES[roleId];
  return titles ? titles[localeOf(locale)] : roleId;
}

function shortText(value, max) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Provide the `teamWorkflowModels` service and apply the lead route to fresh
 * team-lead Agents.
 * @param ctx - Host context.
 * @param config - validated Config with volatile field references.
 */
export function apply(ctx, config) {
  const roleIds = Object.freeze(Object.keys(ROLE_KEYS));

  /**
   * Read the current route of one role. Each call samples the live settings.
   * @param {string} roleId - preset id from {@link ROLE_KEYS}.
   * @returns {{provider: string, model: string} | undefined} route, or undefined when disabled/empty.
   * @throws {Error} for an unknown role or a malformed route (the message names the role).
   */
  function routeFor(roleId) {
    if (!Object.hasOwn(ROLE_KEYS, roleId)) {
      throw new Error(`team-workflow-models: unknown role "${String(roleId)}"; known roles: ${roleIds.join(', ')}`);
    }
    if (config.enabled.get() !== true) return undefined;
    const parsed = parseModelRoute(config[ROLE_KEYS[roleId]].get());
    if (!parsed.ok) {
      throw new Error(`team-workflow-models: role "${roleId}": ${parsed.error}`);
    }
    return parsed.route;
  }

  if (typeof ctx.provide === 'function') {
    ctx.provide('teamWorkflowModels', Object.freeze({ roleIds, routeFor }));
  }

  // ── DSH Go native UI: per-role model picker over the same volatile Config ──

  let catalogCache = { at: 0, value: undefined };

  /** Current route per Config field, read from live settings with Config fallback. */
  function readRoutes() {
    let described;
    try {
      const rows = ctx.get('settings')?.describe?.();
      const row = Array.isArray(rows) ? rows.find((entry) => entry?.ns === SETTINGS_NS) : undefined;
      if (row && row.value && typeof row.value === 'object') described = row.value;
    } catch {
      // fall back to the Config field refs
    }
    const routes = {};
    for (const field of Object.values(ROLE_KEYS)) {
      let raw = described?.[field];
      if (typeof raw !== 'string') {
        try {
          raw = config?.[field]?.get?.();
        } catch {
          raw = undefined;
        }
      }
      routes[field] = typeof raw === 'string' ? raw.trim() : '';
    }
    return routes;
  }

  /** Live model catalog of the `llm` service, capped and cached briefly. */
  async function loadCatalog() {
    const now = Date.now();
    if (catalogCache.value !== undefined && now - catalogCache.at < CATALOG_TTL_MS) return catalogCache.value;
    const llm = ctx.get('llm');
    const empty = { available: false, models: [] };
    if (!llm || typeof llm.listProviders !== 'function' || typeof llm.listModels !== 'function') {
      catalogCache = { at: now, value: empty };
      return empty;
    }
    let providers;
    try {
      providers = llm.listProviders();
    } catch {
      providers = [];
    }
    const models = [];
    const seenValues = new Set();
    const usedLabels = new Set();
    for (const provider of Array.isArray(providers) ? providers : []) {
      const providerId = typeof provider === 'string' ? provider : provider?.id;
      if (typeof providerId !== 'string' || providerId === '') continue;
      let list;
      try {
        list = await llm.listModels(providerId);
      } catch {
        continue;
      }
      for (const model of Array.isArray(list) ? list : []) {
        const modelId = model?.id;
        if (typeof modelId !== 'string' || modelId === '') continue;
        const value = `${providerId}/${modelId}`;
        if (seenValues.has(value)) continue;
        seenValues.add(value);
        const baseName = String(model?.name || modelId);
        let label = shortText(baseName, 60);
        if (usedLabels.has(label)) {
          label = shortText(`${baseName} (${providerId})`, 60);
          let suffix = 2;
          while (usedLabels.has(label)) label = shortText(`${baseName} (${providerId} ${suffix++})`, 60);
        }
        usedLabels.add(label);
        models.push({ value, label });
      }
    }
    const value = { available: models.length > 0, models };
    catalogCache = { at: now, value };
    return value;
  }

  /** Panel data: current route and options for every role, flat keys r_/o_. */
  async function buildData(locale) {
    const t = textsFor(locale);
    const routes = readRoutes();
    const catalog = await loadCatalog();
    const data = { hint: catalog.available ? t.hint : t.noCatalog };
    for (const field of Object.values(ROLE_KEYS)) {
      const current = routes[field] ?? '';
      let models = catalog.models;
      if (current !== '' && !models.some((model) => model.value === current)) {
        models = [{ value: current, label: shortText(current, 60) }, ...models];
      }
      models = models.slice(0, MAX_OPTIONS - 1);
      data[`r_${field}`] = current;
      data[`o_${field}`] = [{ label: t.inherit, value: '' }, ...models];
    }
    return data;
  }

  /** Panel view (v2): one options control per role, bound to the flat data keys. */
  function panelView(caps) {
    const t = textsFor(caps?.locale);
    const children = [{ type: 'text', text: { $: 'data.hint' }, tone: 'muted' }];
    for (const [roleId, field] of Object.entries(ROLE_KEYS)) {
      children.push({ type: 'text', text: roleTitle(roleId, caps?.locale), style: { weight: 'bold' } });
      children.push({
        type: 'options',
        id: `set-${field}`,
        options: { $: `data.o_${field}` },
        selected: { $: `data.r_${field}` },
      });
    }
    return { v: 2, type: 'stack', title: t.title, children };
  }

  /** Action handler that validates a route and writes it to the profile settings. */
  function makeSetHandler(field) {
    return async (scope, event) => {
      const t = textsFor(event?.locale);
      const payload = event?.value;
      const raw = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload.value : payload;
      if (typeof raw !== 'string') return { toast: t.invalid };
      const parsed = parseModelRoute(raw);
      if (!parsed.ok) return { toast: t.invalid };
      const settings = ctx.get('settings');
      if (!settings || typeof settings.update !== 'function') return { toast: t.noSettings };
      try {
        await settings.update(SETTINGS_NS, { [field]: raw.trim() });
      } catch (error) {
        ctx.logger?.warn?.(
          `team-workflow-models: failed to save role model route: ${error instanceof Error ? error.message : String(error)}`,
        );
        return { toast: t.failed };
      }
      let data;
      try {
        data = await buildData(event?.locale);
      } catch {
        data = { hint: t.noCatalog };
        for (const key of Object.values(ROLE_KEYS)) {
          data[`r_${key}`] = '';
          data[`o_${key}`] = [{ label: t.inherit, value: '' }];
        }
      }
      return { patch: data, toast: t.saved };
    };
  }

  ctx.inject(['dshGo'], (child) => {
    child.dshGo.panel('role-models', {
      view: (scope, caps) => panelView(caps),
      data: async (scope, emit, caps) => {
        try {
          emit(await buildData(caps?.locale));
        } catch {
          const t = textsFor(caps?.locale);
          const fallback = { hint: t.noCatalog };
          for (const field of Object.values(ROLE_KEYS)) {
            fallback[`r_${field}`] = '';
            fallback[`o_${field}`] = [{ label: t.inherit, value: '' }];
          }
          emit(fallback);
        }
        return () => {};
      },
      actions: Object.fromEntries(Object.values(ROLE_KEYS).map((field) => [`set-${field}`, makeSetHandler(field)])),
    });
  });

  ctx.on('agent/created', async ({ agent, source }) => {
    if (source !== 'startup') return;
    try {
      // Read the service lazily: the settings plugin must not depend on agentPresets.
      const presetId = ctx.get('agentPresets')?.composedPreset(agent?.ctx);
      if (presetId !== 'team-lead') return;
      const route = routeFor('team-lead');
      if (route === undefined) return;
      const llm = ctx.get('llm');
      if (llm === undefined) {
        ctx.logger.warn('team-workflow-models: cannot apply the team-lead model route because the `llm` service is unavailable');
        return;
      }
      // Validate the configured route before selecting it; an unknown provider/model stays unused.
      await llm.resolveModelInfo(route.provider, route.model, undefined);
      const current = agent.model.current();
      const keepEffort =
        current !== undefined &&
        current.provider === route.provider &&
        current.model === route.model &&
        current.reasoningEffort !== undefined;
      agent.model.select(
        keepEffort
          ? { provider: route.provider, model: route.model, reasoningEffort: current.reasoningEffort }
          : { provider: route.provider, model: route.model },
      );
    } catch (error) {
      ctx.logger.warn(
        `team-workflow-models: failed to apply the team-lead model route: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  });
}

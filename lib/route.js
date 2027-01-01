/**
 * Pure role/model route logic shared by the Host settings plugin (index.js),
 * the delegation tool (subagent-tool.js), and the bundle tests.
 *
 * No Cordis or DSH imports: this module stays runnable with plain `node`.
 */

/**
 * Team-workflow preset id → camelCase settings field in the Host plugin Config.
 * Order matches the team-lead prompt and the preset order in cordis.patch.yml.
 */
export const ROLE_KEYS = Object.freeze({
  'team-lead': 'teamLead',
  'sdd-architect': 'sddArchitect',
  'team-coder': 'teamCoder',
  'team-explorer': 'teamExplorer',
  'code-reviewer': 'codeReviewer',
  'qa': 'qa',
  'egm-zoom-out': 'egmZoomOut',
  'egm-comprehension': 'egmComprehension',
  'egm-design': 'egmDesign',
  'egm-structural': 'egmStructural',
  'egm-style': 'egmStyle',
  'egm-implementation-readiness': 'egmImplementationReadiness',
  'egm-codebase-details': 'egmCodebaseDetails',
});

/** Presets a delegation tool may start; the lead delegates, it is not delegated to. */
export const DELEGATABLE_ROLES = Object.freeze(
  Object.keys(ROLE_KEYS).filter((roleId) => roleId !== 'team-lead'),
);

/**
 * Parse one role model route in the "provider/model" format.
 *
 * The route is split at the first "/" so a model id may itself contain "/"
 * (for example "provider-a/team/model-1" → provider "provider-a",
 * model "team/model-1"). Surrounding whitespace is trimmed.
 *
 * @param {unknown} raw - Configured route text.
 * @returns {{ok: true, route: {provider: string, model: string} | undefined} | {ok: false, error: string}}
 *   An empty value means "do not override the role's model" (route undefined);
 *   a malformed value returns a readable error instead of throwing.
 */
export function parseModelRoute(raw) {
  if (raw === undefined || raw === null) return { ok: true, route: undefined };
  if (typeof raw !== 'string') {
    return { ok: false, error: 'model route must be a string in "provider/model" format' };
  }
  const text = raw.trim();
  if (text === '') return { ok: true, route: undefined };
  const slash = text.indexOf('/');
  if (slash < 0) {
    return { ok: false, error: `model route "${raw}" must have the form "provider/model"` };
  }
  const provider = text.slice(0, slash).trim();
  const model = text.slice(slash + 1).trim();
  if (provider === '' || model === '') {
    return {
      ok: false,
      error: `model route "${raw}" must name a non-empty provider and model as "provider/model"`,
    };
  }
  return { ok: true, route: { provider, model } };
}

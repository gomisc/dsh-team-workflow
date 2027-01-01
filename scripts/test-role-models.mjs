#!/usr/bin/env node
// Unit tests for the pure role/model route logic (lib/route.js).
// No DSH dependencies: run `node scripts/test-role-models.mjs` from the bundle directory.
import assert from 'node:assert/strict';
import { DELEGATABLE_ROLES, ROLE_KEYS, parseModelRoute } from '../lib/route.js';

// ── Role tables ───────────────────────────────────────────────────────────
assert.deepEqual(
  { ...ROLE_KEYS },
  {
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
  },
  'ROLE_KEYS must map every team preset to its settings field',
);
assert.equal(Object.keys(ROLE_KEYS).length, 13, 'ROLE_KEYS has 13 roles');
assert.deepEqual(
  [...DELEGATABLE_ROLES],
  [
    'sdd-architect',
    'team-coder',
    'team-explorer',
    'code-reviewer',
    'qa',
    'egm-zoom-out',
    'egm-comprehension',
    'egm-design',
    'egm-structural',
    'egm-style',
    'egm-implementation-readiness',
    'egm-codebase-details',
  ],
  'DELEGATABLE_ROLES is every role except team-lead, in prompt order',
);
assert.equal(DELEGATABLE_ROLES.includes('team-lead'), false, 'team-lead is not delegatable');
assert.equal(DELEGATABLE_ROLES.length, 12, 'twelve delegatable roles');
assert.equal(new Set(DELEGATABLE_ROLES).size, DELEGATABLE_ROLES.length, 'no duplicate roles');
for (const roleId of DELEGATABLE_ROLES) assert.ok(roleId in ROLE_KEYS, `delegatable role ${roleId} has a settings field`);

// ── parseModelRoute: empty means "no override" ────────────────────────────
for (const empty of [undefined, null, '', '   ', '\t\n']) {
  assert.deepEqual(parseModelRoute(empty), { ok: true, route: undefined }, `empty value ${JSON.stringify(empty)} means no route`);
}

// ── parseModelRoute: valid "provider/model" ───────────────────────────────
assert.deepEqual(
  parseModelRoute('provider-a/team/model-1'),
  { ok: true, route: { provider: 'provider-a', model: 'team/model-1' } },
  'split at the first "/" so the model id may contain "/"',
);
assert.deepEqual(
  parseModelRoute('  provider-b / team/model-2  '),
  { ok: true, route: { provider: 'provider-b', model: 'team/model-2' } },
  'surrounding and per-part whitespace is trimmed',
);
assert.deepEqual(
  parseModelRoute('provider-x/model-9'),
  { ok: true, route: { provider: 'provider-x', model: 'model-9' } },
  'plain provider/model route',
);

// ── parseModelRoute: malformed values return an error, never throw ────────
for (const bad of ['provideronly', ' / ', '/model', 'provider/', 'provider / ', '  /model-x', '/']) {
  const result = parseModelRoute(bad);
  assert.equal(result.ok, false, `expected an error for ${JSON.stringify(bad)}`);
  assert.equal(typeof result.error, 'string');
  assert.ok(result.error.length > 0, `error message is non-empty for ${JSON.stringify(bad)}`);
  assert.equal(result.route, undefined, `no route is returned for ${JSON.stringify(bad)}`);
}
for (const badType of [42, true, {}, ['provideronly', 'model']]) {
  const result = parseModelRoute(badType);
  assert.equal(result.ok, false, `expected an error for non-string ${JSON.stringify(badType)}`);
  assert.equal(result.route, undefined);
}

console.log('OK: role model route logic');
console.log(`checked: ${Object.keys(ROLE_KEYS).length} roles, ${DELEGATABLE_ROLES.length} delegatable, parseModelRoute cases`);

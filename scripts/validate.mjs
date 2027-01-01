#!/usr/bin/env node
// Structural validation for the dsh-team-workflow bundle.
// No external dependencies: run `node scripts/validate.mjs` from the bundle directory.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const errors = [];

const requiredFiles = [
  'package.json',
  'LICENSE',
  'ATTRIBUTION.md',
  'cordis.patch.yml',
  'index.js',
  'subagent-tool.js',
  'lib/route.js',
  'skills/team-workflow/SKILL.md',
  'skills/team-sdd-intent/SKILL.md',
  'skills/team-sdd-plan/SKILL.md',
  'skills/team-spec/SKILL.md',
  'skills/team-tdd-bdd/SKILL.md',
  'skills/team-code-review/SKILL.md',
  'skills/team-delegation/SKILL.md',
  'skills/team-egm-review/SKILL.md',
  'skills/team-debugging/SKILL.md',
  'skills/team-verification/SKILL.md',
  'skills/team-ponytail/SKILL.md',
  'skills/team-qiushi/SKILL.md',
  'locale/en.json',
  'locale/ru.json',
  'locale/zh.json',
  'icon.svg',
  'README.md',
  'scripts/test-role-models.mjs',
  'scripts/test-subagent-tool.mjs',
  'scripts/test-host-settings.mjs',
  'scripts/test-dshgo-ui.mjs',
];

const presetRowIds = [
  'preset-team-lead',
  'preset-sdd-architect',
  'preset-team-coder',
  'preset-team-explorer',
  'preset-code-reviewer',
  'preset-qa',
  'preset-egm-zoom-out',
  'preset-egm-comprehension',
  'preset-egm-design',
  'preset-egm-structural',
  'preset-egm-style',
  'preset-egm-implementation-readiness',
  'preset-egm-codebase-details',
];

for (const rel of requiredFiles) {
  const full = join(root, rel);
  if (!existsSync(full)) {
    errors.push(`missing required file: ${rel}`);
  } else if (statSync(full).size === 0) {
    errors.push(`empty required file: ${rel}`);
  }
}

function readJson(rel) {
  const full = join(root, rel);
  if (!existsSync(full)) return undefined;
  try {
    return JSON.parse(readFileSync(full, 'utf8'));
  } catch (error) {
    errors.push(`invalid JSON in ${rel}: ${error.message}`);
    return undefined;
  }
}

const pkg = readJson('package.json');
if (pkg) {
  if (pkg.name !== 'dsh-team-workflow') errors.push(`package.json name must be "dsh-team-workflow", got ${JSON.stringify(pkg.name)}`);
  if (pkg.version !== '2.0.0') {
    errors.push(`package.json version must be "2.0.0", got ${JSON.stringify(pkg.version)}`);
  }
  if (pkg.type !== 'module') errors.push('package.json type must be "module"');
  if ('private' in pkg) errors.push('package.json must not be marked private (the bundle is published to npm)');
  if (pkg.license !== 'MIT') errors.push(`package.json license must be "MIT", got ${JSON.stringify(pkg.license)}`);
  const keywords = Array.isArray(pkg.keywords) ? pkg.keywords : [];
  for (const word of ['dsh', 'dsh-plugin', 'deepseek-harness', 'agent-team', 'subagent', 'workflow', 'sdd', 'code-review', 'tdd']) {
    if (!keywords.includes(word)) errors.push(`package.json keywords is missing "${word}"`);
  }
  if (typeof pkg.scripts?.test !== 'string' || !pkg.scripts.test.includes('validate.mjs')) {
    errors.push('package.json scripts.test must run the bundle tests');
  }
  if (pkg.main !== './index.js') errors.push(`package.json main must be "./index.js", got ${JSON.stringify(pkg.main)}`);
  const exports = pkg.exports ?? {};
  if (exports['.'] !== './index.js') errors.push('package.json exports["."] must be "./index.js"');
  if (exports['./subagent-tool'] !== './subagent-tool.js') errors.push('package.json exports["./subagent-tool"] must be "./subagent-tool.js"');
  for (const key of ['./package.json', './locale/*.json', './icon']) {
    if (!(key in exports)) errors.push(`package.json exports is missing "${key}"`);
  }
  if (exports['./package.json'] !== './package.json') errors.push('package.json exports["./package.json"] must be "./package.json"');
  if (exports['./locale/*.json'] !== './locale/*.json') errors.push('package.json exports["./locale/*.json"] must be "./locale/*.json"');
  if (exports['./icon'] !== './icon.svg') errors.push('package.json exports["./icon"] must be "./icon.svg"');
  if (pkg.dsh?.bundle?.patch !== './cordis.patch.yml') {
    errors.push('package.json dsh.bundle.patch must be "./cordis.patch.yml"');
  }
  const files = Array.isArray(pkg.files) ? pkg.files : [];
  for (const entry of ['cordis.patch.yml', 'index.js', 'subagent-tool.js', 'lib', 'skills', 'scripts', 'locale/*.json', 'icon.svg', 'README.md', 'ATTRIBUTION.md', 'LICENSE']) {
    if (!files.includes(entry)) errors.push(`package.json files is missing "${entry}"`);
  }
  const deps = pkg.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {};
  for (const dep of Object.keys(deps)) {
    if (dep.startsWith('@deepseek-ai/')) {
      errors.push(`package.json dependencies must not list DSH package "${dep}"; declare it in peerDependencies (runtime) and devDependencies (tests)`);
    }
  }
  const peers = pkg.peerDependencies && typeof pkg.peerDependencies === 'object' ? pkg.peerDependencies : {};
  const devDeps = pkg.devDependencies && typeof pkg.devDependencies === 'object' ? pkg.devDependencies : {};
  const runtimePeers = {
    '@deepseek-ai/schemastery': '^3.20.1',
    '@deepseek-ai/dsh-tools': '^0.3.0-rc.2',
    '@deepseek-ai/dsh-subagent': '^0.3.0-rc.2',
  };
  for (const [dep, want] of Object.entries(runtimePeers)) {
    if (peers[dep] !== want) errors.push(`package.json peerDependencies["${dep}"] must be "${want}", got ${JSON.stringify(peers[dep])}`);
    if (devDeps[dep] !== want && devDeps[dep] !== want.replace(/^\^/, '')) {
      errors.push(`package.json devDependencies["${dep}"] must be "${want}" or its exact version, got ${JSON.stringify(devDeps[dep])}`);
    }
    const meta = pkg.peerDependenciesMeta?.[dep];
    if (!meta || meta.optional !== true) {
      errors.push(`package.json peerDependenciesMeta["${dep}"] must be { "optional": true } so DSH packages are not auto-installed into profiles`);
    }
  }
  if (!pkg.engines || typeof pkg.engines !== 'object' || pkg.engines.dsh !== '^0.3.0-rc.2') {
    errors.push(`package.json engines.dsh must be "^0.3.0-rc.2", got ${JSON.stringify(pkg.engines?.dsh)}`);
  }

  // DSH Go native manifest: role-model settings entry and panel.
  const go = pkg.dshGo;
  const locales = ['ru', 'en', 'zh'];
  if (!go || typeof go !== 'object') {
    errors.push('package.json dshGo manifest is missing');
  } else {
    if (go.v !== 1) errors.push(`package.json dshGo.v must be 1, got ${JSON.stringify(go.v)}`);
    for (const locale of locales) {
      const title = go.title?.[locale];
      if (typeof title !== 'string' || title.length === 0) errors.push(`package.json dshGo.title.${locale} is missing`);
      else if (title.length > 24) errors.push(`package.json dshGo.title.${locale} is ${title.length} chars (max 24)`);
    }
    if (go.icon !== 'model') errors.push(`package.json dshGo.icon must be "model", got ${JSON.stringify(go.icon)}`);
    const contributes = go.contributes && typeof go.contributes === 'object' ? go.contributes : {};
    const settingsItems = Array.isArray(contributes['settings.items']) ? contributes['settings.items'] : [];
    const panels = Array.isArray(contributes.panels) ? contributes.panels : [];
    const entry = settingsItems.find((item) => item?.id === 'role-models-entry');
    if (!entry) {
      errors.push('package.json dshGo.contributes["settings.items"] is missing the "role-models-entry" item');
    } else {
      if (entry.group !== 'plugins') errors.push('dshGo role-models-entry group must be "plugins"');
      if (entry.kind !== 'panel') errors.push('dshGo role-models-entry kind must be "panel"');
      if (entry.panel !== 'role-models') errors.push('dshGo role-models-entry must open panel "role-models"');
      for (const locale of locales) {
        const label = entry.label?.[locale];
        if (typeof label !== 'string' || label.length === 0) errors.push(`dshGo role-models-entry label.${locale} is missing`);
        else if (label.length > 16) errors.push(`dshGo role-models-entry label.${locale} is ${label.length} chars (max 16)`);
        const subtitle = entry.subtitle?.[locale];
        if (typeof subtitle !== 'string' || subtitle.length === 0) errors.push(`dshGo role-models-entry subtitle.${locale} is missing`);
        else if (subtitle.length > 40) errors.push(`dshGo role-models-entry subtitle.${locale} is ${subtitle.length} chars (max 40)`);
      }
    }
    const panel = panels.find((item) => item?.id === 'role-models');
    if (!panel) {
      errors.push('package.json dshGo.contributes.panels is missing the "role-models" panel');
    } else {
      for (const locale of locales) {
        const title = panel.title?.[locale];
        if (typeof title !== 'string' || title.length === 0) errors.push(`dshGo role-models panel title.${locale} is missing`);
        else if (title.length > 16) errors.push(`dshGo role-models panel title.${locale} is ${title.length} chars (max 16)`);
      }
      const placement = Array.isArray(panel.placement) ? panel.placement : [];
      for (const spot of ['features', 'plugin']) {
        if (!placement.includes(spot)) errors.push(`dshGo role-models panel placement is missing "${spot}"`);
      }
    }
    const ids = [];
    for (const [surface, list] of Object.entries(contributes)) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (typeof item?.id === 'string') ids.push({ surface, id: item.id });
      }
    }
    const seenIds = new Set();
    for (const { surface, id } of ids) {
      if (seenIds.has(id)) errors.push(`dshGo id "${id}" is duplicated across contributions (${surface})`);
      seenIds.add(id);
    }
  }
}

for (const rel of ['locale/en.json', 'locale/ru.json', 'locale/zh.json']) {
  const data = readJson(rel);
  if (!data) continue;
  const meta = data.meta;
  if (!meta || typeof meta !== 'object') {
    errors.push(`${rel}: missing meta object`);
    continue;
  }
  if (typeof meta.title !== 'string' || meta.title.trim() === '') errors.push(`${rel}: meta.title is empty`);
  if (typeof meta.description !== 'string' || meta.description.trim() === '') errors.push(`${rel}: meta.description is empty`);
  if ('detail' in meta) errors.push(`${rel}: meta.detail must be absent (the bundle page falls back to README.md)`);
}

// Minimal YAML frontmatter reader for SKILL.md (single-line scalar keys).
function parseFrontmatter(text, rel) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) {
    errors.push(`${rel}: missing YAML frontmatter`);
    return undefined;
  }
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    const sep = line.indexOf(':');
    if (sep < 0) continue;
    const key = line.slice(0, sep).trim();
    let value = line.slice(sep + 1).trim();
    if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) {
      value = value.slice(1, -1);
    }
    data[key] = value;
  }
  return data;
}

const skillDirs = [
  'team-workflow',
  'team-sdd-intent',
  'team-sdd-plan',
  'team-spec',
  'team-tdd-bdd',
  'team-code-review',
  'team-delegation',
  'team-egm-review',
  'team-debugging',
  'team-verification',
  'team-ponytail',
  'team-qiushi',
];
for (const dir of skillDirs) {
  const rel = `skills/${dir}/SKILL.md`;
  const full = join(root, rel);
  if (!existsSync(full)) continue;
  const text = readFileSync(full, 'utf8');
  const fm = parseFrontmatter(text, rel);
  if (!fm) continue;
  if (!fm.name) errors.push(`${rel}: frontmatter name is missing`);
  if (fm.name && fm.name !== dir) errors.push(`${rel}: frontmatter name "${fm.name}" does not match directory name "${dir}"`);
  if (!fm.description) errors.push(`${rel}: frontmatter description is missing`);
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
  if (body === '') errors.push(`${rel}: skill body is empty`);
}

const patchPath = join(root, 'cordis.patch.yml');
if (existsSync(patchPath)) {
  const patch = readFileSync(patchPath, 'utf8');
  const rowMatches = [...patch.matchAll(/^    - id: (preset-[a-z0-9-]+)\s*$/gm)];
  const presetBlocks = new Map();
  rowMatches.forEach((match, index) => {
    const start = match.index;
    const end = index + 1 < rowMatches.length ? rowMatches[index + 1].index : patch.length;
    presetBlocks.set(match[1], patch.slice(start, end));
  });
  for (const id of presetRowIds) {
    if (!presetBlocks.has(id)) {
      errors.push(`cordis.patch.yml: preset row "${id}" not found`);
    }
  }
  for (const id of ['agent-preset-registry', 'agent-team', 'subagent']) {
    if (!new RegExp(`^\\s*-\\s+id:\\s+${id}\\s*$`, 'm').test(patch)) {
      errors.push(`cordis.patch.yml: override row "${id}" not found`);
    }
  }
  if (!patch.includes("createRequire(baseUrl).resolve('dsh-team-workflow/package.json')")) {
    errors.push('cordis.patch.yml: skill directory expression resolving "dsh-team-workflow/package.json" not found');
  }
  const leadBlock = presetBlocks.get('preset-team-lead') ?? '';
  if (!/^\s*- id: tool-plugin-manager\s*$/m.test(leadBlock)) {
    errors.push('cordis.patch.yml: preset-team-lead has no tool-plugin-manager row');
  }
  if (!/^\s*- id: tool-team-subagent\s*$/m.test(leadBlock)) {
    errors.push('cordis.patch.yml: preset-team-lead has no tool-team-subagent row');
  }
  if (/^\s*name:\s*['"]?@deepseek-ai\/dsh-tool-subagent['"]?\s*$/m.test(leadBlock) || /^\s*- id: tool-subagent\s*$/m.test(leadBlock)) {
    errors.push('cordis.patch.yml: preset-team-lead still uses the stock @deepseek-ai/dsh-tool-subagent');
  }
  // Role and skill inventories shared by the structural and parsed checks.
  const knownRoles = [
    'team-lead',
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
  ];
  const delegatableRoles = knownRoles.filter((roleId) => roleId !== 'team-lead');
  const knownSkills = [
    'team-workflow',
    'team-spec',
    'team-sdd-intent',
    'team-sdd-plan',
    'team-tdd-bdd',
    'team-code-review',
    'team-delegation',
    'team-egm-review',
    'team-debugging',
    'team-verification',
    'team-ponytail',
    'team-qiushi',
  ];
  if (presetRowIds.length !== 13) errors.push(`validate: expected 13 preset rows in the inventory, got ${presetRowIds.length}`);
  if (delegatableRoles.length !== 12) errors.push(`validate: expected 12 delegatable roles, got ${delegatableRoles.length}`);
  if (skillDirs.length !== 12) errors.push(`validate: expected 12 skills, got ${skillDirs.length}`);

  // Read-only invariant: team-lead, team-explorer and the egm-* presets must
  // not write files and must not have shell access; only the lead asks the user.
  const readOnlyPresets = ['preset-team-lead', 'preset-team-explorer', 'preset-egm-zoom-out', 'preset-egm-comprehension', 'preset-egm-design', 'preset-egm-structural', 'preset-egm-style', 'preset-egm-implementation-readiness', 'preset-egm-codebase-details'];
  for (const id of readOnlyPresets) {
    const block = presetBlocks.get(id) ?? '';
    if (!/write:\s*false/.test(block) || !/edit:\s*false/.test(block) || !/applyPatch:\s*false/.test(block)) {
      errors.push(`cordis.patch.yml: ${id} tool-fs must set write/edit/applyPatch to false (read-only invariant)`);
    }
    if (/^\s*- id: tool-bash\s*$/m.test(block) || /^\s*- id: tool-pwsh\s*$/m.test(block)) {
      errors.push(`cordis.patch.yml: ${id} must not have tool-bash/tool-pwsh (read-only invariant)`);
    }
  }
  const askUserBlocks = readOnlyPresets.filter((id) => /^\s*- id: tool-ask-user\s*$/m.test(presetBlocks.get(id) ?? ''));
  if (askUserBlocks.length !== 1 || askUserBlocks[0] !== 'preset-team-lead') {
    errors.push(`cordis.patch.yml: only preset-team-lead may have tool-ask-user (found in: ${askUserBlocks.join(', ') || 'none'})`);
  }

  // Key skills per role (persona text must load them).
  const roleSkillRequirements = [
    ['preset-team-lead', ['team-workflow', 'team-sdd-intent', 'team-spec', 'team-sdd-plan', 'team-egm-review', 'team-tdd-bdd', 'team-code-review', 'team-delegation', 'team-verification', 'team-qiushi', 'team-debugging', 'team-ponytail']],
    ['preset-sdd-architect', ['team-workflow', 'team-spec', 'team-sdd-plan', 'team-sdd-intent', 'team-egm-review', 'team-ponytail', 'team-qiushi']],
    ['preset-team-coder', ['team-workflow', 'team-ponytail', 'team-qiushi', 'team-verification']],
    ['preset-code-reviewer', ['team-workflow', 'team-tdd-bdd', 'team-code-review', 'team-ponytail', 'team-qiushi']],
    ['preset-qa', ['team-workflow', 'team-tdd-bdd', 'team-debugging', 'team-verification', 'team-qiushi']],
  ];
  for (const [id, skills] of roleSkillRequirements) {
    const block = presetBlocks.get(id) ?? '';
    const personaLine = block.match(/^\s*prefix:\s*\|\-\s*$([\s\S]*?)(?=^\s*- id: )/m)?.[1] ?? '';
    for (const skill of skills) {
      if (!personaLine.includes(skill)) {
        errors.push(`cordis.patch.yml: ${id} persona does not load skill "${skill}"`);
      }
    }
  }

  // Skill bodies must not reference roles or skills that do not exist.
  for (const dir of skillDirs) {
    const rel = `skills/${dir}/SKILL.md`;
    const full = join(root, rel);
    if (!existsSync(full)) continue;
    const text = readFileSync(full, 'utf8');
    const knownToolRows = ['tool-team-subagent', 'team-workflow-models'];
    // A word-boundary match may clip a leading "tool-" prefix, so keep the full
    // tool-name token as well when deciding whether the reference is known.
    const roleRefs = [...text.matchAll(/\b(?:team|egm)-[a-z][a-z0-9-]*/g)].map((m) => m[0]);
    const fullRefs = [...text.matchAll(/\b[a-z][a-z0-9-]*(?:-[a-z0-9]+)+\b/g)].map((m) => m[0]);
    for (const ref of new Set(roleRefs)) {
      if (knownRoles.includes(ref) || knownSkills.includes(ref) || knownToolRows.includes(ref)) continue;
      const hasFull = fullRefs.some((full) => full.endsWith(ref) && knownToolRows.includes(full));
      if (!hasFull) {
        errors.push(`${rel}: references unknown role/skill "${ref}"`);
      }
    }
  }
  const coderBlock = presetBlocks.get('preset-team-coder') ?? '';
  if (!/^\s*- id: tool-pwsh\s*$/m.test(coderBlock)) {
    errors.push('cordis.patch.yml: preset-team-coder has no tool-pwsh row');
  }
  const insertBlocks = [...patch.matchAll(/^- insert:\s*$/gm)];
  if (insertBlocks.length !== 2) {
    errors.push(`cordis.patch.yml: expected 2 insert layers (role models + presets), got ${insertBlocks.length}`);
  }
  if (!/^\s*- id: team-workflow-models\s*$/m.test(patch)) {
    errors.push('cordis.patch.yml: Host settings row "team-workflow-models" not found');
  }
}

// Parse the patch with the stock DSH parser when a DSH installation is present.
// Resolution order: DSH_INSTALL_DIR env var, then /opt/dsh. Without either the
// check is skipped with a note (the rest of the validation still runs).
const dshCandidates = [];
if (process.env.DSH_INSTALL_DIR) dshCandidates.push(process.env.DSH_INSTALL_DIR);
dshCandidates.push('/opt/dsh');
const appBootPath = dshCandidates
  .map((dir) => join(dir, 'node_modules/@deepseek-ai/dsh-app-boot/lib/index.js'))
  .find((candidate) => existsSync(candidate));
if (appBootPath && existsSync(patchPath)) {
  try {
    const { parsePatchList } = await import(appBootPath);
    const patchText = readFileSync(patchPath, 'utf8');
    const parsed = parsePatchList('dsh-team-workflow-validate', patchPath, patchText, 'patches');
    const inserts = parsed.filter((entry) => Array.isArray(entry.insert));
    const overrides = parsed.filter((entry) => !Array.isArray(entry.insert));
    if (inserts.length !== 2) errors.push(`cordis.patch.yml: parsePatchList found ${inserts.length} insert layers, expected 2`);
    for (const id of ['agent-preset-registry', 'agent-team', 'subagent']) {
      if (!overrides.some((row) => row.id === id)) errors.push(`cordis.patch.yml: parsePatchList found no override row "${id}"`);
    }
    const insertedRows = inserts.flatMap((entry) => entry.insert);
    const presetRows = insertedRows.filter((row) => typeof row.id === 'string' && row.id.startsWith('preset-'));
    if (presetRows.length !== 13) errors.push(`cordis.patch.yml: parsePatchList found ${presetRows.length} inserted preset rows, expected 13`);
    const modelsRow = insertedRows.find((row) => row.id === 'team-workflow-models');
    if (!modelsRow) {
      errors.push('cordis.patch.yml: parsePatchList found no inserted row "team-workflow-models"');
    } else {
      if (modelsRow.name !== 'dsh-team-workflow') errors.push(`cordis.patch.yml: team-workflow-models name must be "dsh-team-workflow", got ${JSON.stringify(modelsRow.name)}`);
      const cfg = modelsRow.config && typeof modelsRow.config === 'object' ? modelsRow.config : {};
      if (cfg.enabled !== true) errors.push('cordis.patch.yml: team-workflow-models config.enabled must be true');
      for (const field of ['teamLead', 'sddArchitect', 'teamCoder', 'teamExplorer', 'codeReviewer', 'qa', 'egmZoomOut', 'egmComprehension', 'egmDesign', 'egmStructural', 'egmStyle', 'egmImplementationReadiness', 'egmCodebaseDetails']) {
        if (!(field in cfg)) errors.push(`cordis.patch.yml: team-workflow-models config is missing field "${field}"`);
      }
    }
    // Parsed checks: 13 presets, read-only invariants, key skills per role.
    if (presetRows.length !== 13) errors.push(`cordis.patch.yml: parsePatchList found ${presetRows.length} preset rows, expected 13`);
    const readOnlyParsed = ['preset-team-lead', 'preset-team-explorer', 'preset-egm-zoom-out', 'preset-egm-comprehension', 'preset-egm-design', 'preset-egm-structural', 'preset-egm-style', 'preset-egm-implementation-readiness', 'preset-egm-codebase-details'];
    for (const id of readOnlyParsed) {
      const row = insertedRows.find((candidate) => candidate.id === id);
      if (!row) continue;
      const plugins = Array.isArray(row.config?.plugins) ? row.config.plugins : [];
      const fsRow = plugins.find((plugin) => plugin.id === 'tool-fs');
      const fsCfg = fsRow?.config ?? {};
      if (fsCfg.write !== false || fsCfg.edit !== false || fsCfg.applyPatch !== false) {
        errors.push(`cordis.patch.yml: parsed ${id} tool-fs must set write/edit/applyPatch to false`);
      }
      if (plugins.some((plugin) => plugin.id === 'tool-bash' || plugin.id === 'tool-pwsh')) {
        errors.push(`cordis.patch.yml: parsed ${id} must not have tool-bash/tool-pwsh`);
      }
      if (id !== 'preset-team-lead' && plugins.some((plugin) => plugin.id === 'tool-ask-user')) {
        errors.push(`cordis.patch.yml: parsed ${id} must not have tool-ask-user (only the lead asks the user)`);
      }
    }
    const askUserParsed = insertedRows.filter((row) => Array.isArray(row.config?.plugins) && row.config.plugins.some((plugin) => plugin.id === 'tool-ask-user'));
    if (askUserParsed.length !== 1 || askUserParsed[0].id !== 'preset-team-lead') {
      errors.push('cordis.patch.yml: parsed patch must have tool-ask-user only in preset-team-lead');
    }
    const parsedSkillRequirements = [
      ['preset-sdd-architect', ['team-spec', 'team-sdd-plan', 'team-sdd-intent', 'team-egm-review']],
      ['preset-code-reviewer', ['team-tdd-bdd', 'team-code-review']],
      ['preset-qa', ['team-tdd-bdd', 'team-debugging', 'team-verification']],
    ];
    for (const [id, skills] of parsedSkillRequirements) {
      const row = insertedRows.find((candidate) => candidate.id === id);
      const plugins = Array.isArray(row?.config?.plugins) ? row.config.plugins : [];
      const persona = plugins.find((plugin) => plugin.id === 'persona');
      const prefix = typeof persona?.config?.prefix === 'string' ? persona.config.prefix : '';
      for (const skill of skills) {
        if (!prefix.includes(skill)) errors.push(`cordis.patch.yml: parsed ${id} persona does not load skill "${skill}"`);
      }
    }

    // Every new role preset must carry the full coder-style tool set.
    for (const presetId of ['preset-sdd-architect', 'preset-code-reviewer', 'preset-qa']) {
      const row = insertedRows.find((candidate) => candidate.id === presetId);
      if (!row) {
        errors.push(`cordis.patch.yml: parsePatchList found no inserted row "${presetId}"`);
        continue;
      }
      const plugins = Array.isArray(row.config?.plugins) ? row.config.plugins : [];
      for (const requiredId of [
        'persona',
        'agent-instructions',
        'time-context',
        'tool-bash',
        'tool-pwsh',
        'tool-fs',
        'tool-fs-search',
        'tool-jobs',
        'tool-todo',
        'skill-filesystem',
        'tool-skill',
        'tool-subagent-control',
        'tool-web',
        'compaction',
      ]) {
        if (!plugins.some((plugin) => plugin.id === requiredId)) {
          errors.push(`cordis.patch.yml: parsed ${presetId} has no ${requiredId} row`);
        }
      }
      const skillDir = plugins.find((plugin) => plugin.id === 'skill-filesystem');
      const dirs = skillDir?.config?.customSkillDirs;
      if (!Array.isArray(dirs) || dirs.length !== 2) {
        errors.push(`cordis.patch.yml: parsed ${presetId} skill-filesystem must have two customSkillDirs`);
      }
    }
    const leadRow = insertedRows.find((row) => row.id === 'preset-team-lead');
    if (leadRow) {
      const plugins = Array.isArray(leadRow.config?.plugins) ? leadRow.config.plugins : [];
      if (!plugins.some((plugin) => plugin.id === 'tool-team-subagent' && plugin.name === 'dsh-team-workflow/subagent-tool')) {
        errors.push('cordis.patch.yml: parsed preset-team-lead has no tool-team-subagent → dsh-team-workflow/subagent-tool row');
      }
      if (plugins.some((plugin) => plugin.id === 'tool-subagent' || plugin.name === '@deepseek-ai/dsh-tool-subagent')) {
        errors.push('cordis.patch.yml: parsed preset-team-lead still has the stock tool-subagent row');
      }
      if (!plugins.some((plugin) => plugin.id === 'tool-subagent-control')) {
        errors.push('cordis.patch.yml: parsed preset-team-lead lost its tool-subagent-control row');
      }
    } else {
      errors.push('cordis.patch.yml: parsePatchList found no inserted row "preset-team-lead"');
    }
    // Preset order 20..32 must follow the ROLE_KEYS order of the 2.0 team.
    const expectedOrder = [
      ['preset-team-lead', 20],
      ['preset-sdd-architect', 21],
      ['preset-team-coder', 22],
      ['preset-team-explorer', 23],
      ['preset-code-reviewer', 24],
      ['preset-qa', 25],
      ['preset-egm-zoom-out', 26],
      ['preset-egm-comprehension', 27],
      ['preset-egm-design', 28],
      ['preset-egm-structural', 29],
      ['preset-egm-style', 30],
      ['preset-egm-implementation-readiness', 31],
      ['preset-egm-codebase-details', 32],
    ];
    for (const [id, order] of expectedOrder) {
      const row = insertedRows.find((candidate) => candidate.id === id);
      if (row && row.config?.order !== order) {
        errors.push(`cordis.patch.yml: ${id} order must be ${order}, got ${JSON.stringify(row.config?.order)}`);
      }
    }
  } catch (error) {
    errors.push(`cordis.patch.yml: parsePatchList failed: ${error.message}`);
  }
} else {
  console.log(
    'note: parsePatchList check skipped (no DSH installation found; set DSH_INSTALL_DIR or install DSH at /opt/dsh to enable it)',
  );
}

const iconPath = join(root, 'icon.svg');
if (existsSync(iconPath)) {
  const icon = readFileSync(iconPath, 'utf8');
  if (statSync(iconPath).size > 256 * 1024) errors.push('icon.svg exceeds 256 KiB');
  if (!/<svg[\s>]/.test(icon) || !/<\/svg>/.test(icon)) errors.push('icon.svg is not a complete SVG document');
  if (/<script|<style|<image|<foreignObject|href\s*=\s*["']https?:/i.test(icon)) {
    errors.push('icon.svg must be self-contained (no script, style, image, foreignObject, or remote href)');
  }
}

if (errors.length > 0) {
  console.error(`FAIL (${errors.length}):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log('OK: bundle structure is valid');
console.log(`checked: ${requiredFiles.length} required files, ${skillDirs.length} skills, ${presetRowIds.length} preset rows, 2 insert layers, parsePatchList`);
process.exit(0);

# dsh-team-workflow

An agent-team bundle for DeepSeek Harness (DSH): role presets, workflow skills, per-role model settings, a team delegation tool, and a native DSH Go settings panel.

## What it is

- 13 agent presets (version 2.0.0): `team-lead` (the default preset: read-only plus brainstorm, delegation and HARD-GATE), `sdd-architect` (writes intent, spec, stage decomposition, stage plans and EGM reports under `workflow/reviews/`), `team-coder` (implementation, green-gate, push + tag), `team-explorer` (read-only reconnaissance), `code-reviewer` (red-gate tests and code review, does not edit production code), `qa` (regression tests for bugs), and seven EGM reviewers — `egm-zoom-out`, `egm-comprehension`, `egm-design`, `egm-structural`, `egm-style`, `egm-implementation-readiness`, `egm-codebase-details`.
- 12 workflow skills: `team-workflow`, `team-spec`, `team-sdd-intent`, `team-sdd-plan`, `team-tdd-bdd`, `team-code-review`, `team-debugging`, `team-verification`, `team-ponytail`, `team-qiushi`, `team-egm-review`, `team-delegation`. Code comments and documentation are in English; preset names/descriptions and persona prompts are Russian (plain strings); DSH Go UI strings are localized (ru/en/zh); skill bodies are Russian-only.
- SDD workflow (Spec-Driven Development): the lead conducts the intent brainstorm (it is the only role with `ask_user_question`), sdd-architect writes intent/spec/plans → 5-stage EGM fan-out → user HARD-GATE approval → stage decomposition (a spec section by sdd-architect) → stage plan → EGM fan-out on the plan → implementation loop (code-reviewer red tests → team-coder green → code-reviewer review → fixes; bugs → qa regression test, fix by team-coder) → stage gate → next stage → final acceptance → push + tag delegated to `team-coder` with the user's consent. Artifacts live under `workflow/{intents,specs,plans,reviews}`; plan files use two-digit stage numbers (`<slug>-stage-NN.md`). Triage keeps a short path for small (S) tasks: the coder writes the changes and tests, code-reviewer only reviews; S skips spec/EGM/plan, and its HARD-GATE is the user's explicit consent to the change before any edit.
- Host settings plugin `team-workflow-models` (`index.js`): `enabled` plus 13 role fields in `provider/model-id` format (adds `sddArchitect`, `codeReviewer`, `qa`). Every field is volatile, so edits apply from the next delegation onward without recomposing the profile. Example route: `provider/model-id` — take the exact route from the model catalog (Settings › Models in DSH Go or the configured llm providers).
- Team delegation tool `dsh-team-workflow/subagent-tool` (mounted as `tool-team-subagent` in the `team-lead` preset) replaces the stock `@deepseek-ai/dsh-tool-subagent`: the role is chosen by the `agent_preset` parameter, while the child's model comes from the role settings and is passed as `agentOptions` — never as a tool argument. For `team-lead`, the route stored in the settings is applied when a fresh lead agent starts.
- Structure validation script: `scripts/validate.mjs`; tests: `scripts/test-role-models.mjs`, `scripts/test-subagent-tool.mjs`, `scripts/test-host-settings.mjs`, `scripts/test-dshgo-ui.mjs` (all run via `npm test`).
- Native DSH Go UI (`dshGo` manifest in `package.json`): the settings entry **Plugins → Agent models** opens the `role-models` panel — one model picker per each of the 13 roles (first option «Inherit», then up to 7 models from the live `llm` catalog). A choice is written to the profile row `team-workflow-models` through `ctx.settings.update(ns, patch)` and applies to the next delegation; current values are read from `settings.describe()` with a fallback to the volatile Config.
- The bundle rows override `agent-preset-registry` (default `team-lead`), `agent-team` (`defaultEnabled: true` — Team mode on by default) and `subagent` (depth 2, up to 12 active subagents). The preset set deliberately excludes the stock `standard` presets. The lead preset has no write/edit/applyPatch file tools but keeps web, ask-user, todo and plugin-manager tools, so it is not strictly read-only: it can read files and search, delegate, browse the web, ask the user, and install/remove bundles through the plugin manager.

## Requirements

- DeepSeek Harness `^0.3.0-rc.2` (`engines.dsh`).
- A profile with agent presets (in the web client it is enabled by `dsh-web-app`).
- A profile based on `dsh-base`: it must contain the `subagent` service row, the `subagent-spawn-in-process` provider row (otherwise the `tool-team-subagent` tool never registers), and `tool-agent-team` (the shared task board). This bundle only overrides/uses those rows; it does not install them.
- The package must be installed into the profile as a plugin (see below); do not add it by hand to `dsh.profile.bundles`.

## Installation

- Through the Plugin Manager in DSH: **Plugins** → **Add plugin** → `dsh-team-workflow` (from npm) or a local directory path.
- Or in a session with the `plugin_manager` tool: `action: install_bundle`, `target` — the npm package name or an absolute path to a directory.

Note: if your profile previously had its own inserted `preset-team-*` rows, remove them **after** installing this bundle: duplicates do not break loading, but profile rows override bundle rows (the last one wins), and the `team-*` skills would silently not appear. Remove only that block (and the `agent-preset-registry` / `agent-team` / `subagent` override rows if they duplicate the bundle).

## Roles and delegation tool

- Roles (parameter `agent_preset` of the `subagent` tool): 12 delegatable roles — `sdd-architect`, `team-coder`, `team-explorer`, `code-reviewer`, `qa`, and the seven `egm-*` lenses. `team-lead` is the delegating side and cannot be delegated to.
- The `subagent` tool accepts 12 `agent_preset` values. The delegation tool is the preset row `tool-team-subagent`; its model-facing name is `subagent`. The child's model is chosen by the role settings, not by `provider`/`model` call parameters — the tool exposes no model arguments.
- The `team-lead` persona prompt is read-only plus delegation: the lead explores the code, plans, keeps the shared task board, and delegates.
- Inherited global tools (`subagent` from `dsh-base`, `subagent_fork`, `workflow`) are not covered by this mechanism; the role invariant applies only to this bundle's `subagent` tool inside the `team-lead` preset.

## Per-role model settings

- Setting fields: `enabled` (default `true`), `teamLead`, `sddArchitect`, `teamCoder`, `teamExplorer`, `codeReviewer`, `qa`, `egmZoomOut`, `egmComprehension`, `egmDesign`, `egmStructural`, `egmStyle`, `egmImplementationReadiness`, `egmCodebaseDetails` — 13 role fields plus `enabled`. A value is a `provider/model` string, split at the first `/` (the model id may itself contain `/`), surrounding whitespace is trimmed.
- **An empty field** means the child inherits the parent's model; if the parent has no provider/model, the delegation fails with `MODEL_UNAVAILABLE`. The Host setting `subagent-model-selection-settings` (`defaultModel`) is deliberately not applied to role routes, and its `allowedModels` allowlist does not filter role routes either.
- A malformed route raises an error naming the role (for `team-lead` — a warning in the log and the model selection is skipped; for a delegation — an errored tool result and no child agent). Both the `team-lead` route and a delegation role route are validated through `llm.resolveModelInfo` before selection/activation, so an unknown provider/model gives a readable error. If the `llm` service is unavailable, the check is skipped: for `team-lead` the route is not applied (warning, selection skipped), and for a delegation the validation falls through to the subagent service itself.
- `teamLead` applies only to new sessions (`agent/created`, `source === 'startup'`). A resumed session keeps the model recorded in it; switching presets on an empty session does not apply the model — a known limitation.
- Changing the `team-lead` route resets the reasoning effort to the new model's default; if the route matches the current one, the selected effort is kept.
- The `teamWorkflowModels` service is optional for the tool: if the `team-workflow-models` row is disabled or absent, the tool still works and the role inherits the parent's model.

### DSH Go native UI

- **Plugins → Agent models** (panel `role-models`). Each role shows a picker with at most 8 options: «Inherit» plus up to 7 options; if the current route is outside the catalog it stays selectable and takes one slot, leaving fewer catalog models. The choice is written to the profile row `team-workflow-models` and applies to the next delegation.
- If the model catalog is unavailable, only the inherit option remains, with a hint text.

### Web client

- There is no dedicated settings page on Web: edit the `team-workflow-models` row in the profile patch / Config Editor (a row override replaces the config entirely — list all fields) or use the volatile Config fields through `settings.describe`. The DSH Go panel is the only built-in form.

## Configuration via cordis.patch.yml

- The bundle patch (`cordis.patch.yml`) inserts the `team-workflow-models` Host row, the 13 preset rows, and overrides `agent-preset-registry`, `agent-team`, and `subagent`.
- Subagent limits: `maxDepth: 2`, `maxActiveSubagents: 12`; task board: `maxTasks: 256`, Team mode on by default.
- The default delegation role of the tool is `team-coder` (`tool-team-subagent` config `defaultPreset`).
- Comments in the patch are in English; the patch structure must stay valid YAML for DSH's patch parser.

## Recompose

- HMR watches the profile patch files and the profile manifest; root modules are not watched by default (`root: []`). Changed files of an installed/linked package are picked up by comparison on the next recompose, not by a watcher.
- To pick up changes of a linked/installed bundle, trigger the next recompose with `set_plugin` on the specific row (for example `set_plugin team-workflow-models enabled:true` or `set_plugin preset-team-lead enabled:true`) or by touching a profile patch file. Do not use `set_bundle` for recompose — it re-appends the bundle to the end of `dsh.profile.bundles`.
- Without HMR, changes are restart-required.
- Re-running `install_bundle` with the same spec over an already installed package fails with `already-installed` (application failed, error.code `already-installed`).

## Clean install and dependencies

- Runtime imports (`@deepseek-ai/schemastery`, `@deepseek-ai/dsh-tools`, `@deepseek-ai/dsh-subagent`) are declared in `peerDependencies` with `peerDependenciesMeta.optional: true`: for a linked package DSH resolves them from its own installation, so the bundle needs no `node_modules` at runtime, and npm/pnpm will not auto-install DSH packages into your profile.
- `npm install` in the bundle directory is only needed for `devDependencies` and the local tests (`npm test`).
- Compatibility is set by `engines.dsh`: `^0.3.0-rc.2`.

## Verification checklist

- The bundle appears in **Plugins**.
- All 13 `preset-*` rows are active.
- A new session starts under `team-lead`.
- The `skill` tool exists in `team-lead`, `sdd-architect`, `team-coder`, `code-reviewer` and `qa`: the 12 `team-*` skills are present; stock `dsh-doc`/`dsh-upgrade-plugin` and user/project skills may also appear.
- `subagent` accepts the 12 `agent_preset` values (the role model comes from settings, not from call parameters).
- In Plugins the `team-workflow-models` row exists with `enabled` and the 13 role fields (the Web UI does not render them as a form); in DSH Go the setting is **Settings › Plugins → «Agent models» / «Модели агентов»** (panel `role-models`), and at the config level it is the `team-workflow-models` profile row. After editing a role route it applies to the next delegation, and for `team-lead` to a new session.
- `team_task_create` is available.
- `npm test` passes.
- The patch parses through `dsh --profile <name> --dump-config` without duplicate `preset-*` rows.

## Rollback

- `set_bundle dsh-team-workflow enabled:false` (or `remove_bundle` if no duplicate rows exist in the profile).
- If a profile override row `team-workflow-models` was added during testing — remove it; if the default preset points at `team-lead`, restore `standard` or your profile backup.
- If the bundle fails to load: restore the bundle/profile files from backups and restart the engine. Do not rely on a live `set_bundle` when loading is broken — it may not run.
- Verify with a new session.

## Limitations

- Skill bodies and preset persona prompts are in Russian; code comments and documentation are in English, and UI strings are localized (ru/en/zh).
- `teamLead` model selection applies only to fresh sessions, not to resumed ones.
- The per-role model mechanism covers only this bundle's `subagent` tool, not inherited global delegation tools.
- The DSH Go panel shows at most 8 options per role: «Inherit» plus up to 7 options; a current route outside the catalog takes one of those slots.
- The `parsePatchList` check in `scripts/validate.mjs` requires an installed DSH: it looks at `DSH_INSTALL_DIR` (env var) first, then `/opt/dsh`, and skips with a note when neither is found. All other checks run without DSH.

## Attribution

The workflow skills are Russian-language adaptations of the following projects, rewritten in own words (no copied texts); practices only, not code. Full details in [ATTRIBUTION.md](./ATTRIBUTION.md):

- [superpowers](https://github.com/obra/superpowers) — MIT. Intent/brainstorm workflow, spec/plan workflow, delegation workflow, systematic debugging, verification-before-completion, TDD gates.
- EGM reviewer lenses ([google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model)) — Apache-2.0. The 5-stage review fan-out (`egm-*` presets).
- [ponytail](https://github.com/DietrichGebert/ponytail) — MIT. The "lazy senior developer" ladder and minimal-diff discipline.
- [qiushi-skill](https://github.com/HughYau/qiushi-skill) — MIT. Engineering-honesty formulation rules (facts vs conclusions vs unknowns).

## Tests

Run from the bundle directory:

```sh
npm test
```

This runs `scripts/validate.mjs` (structure), `scripts/test-role-models.mjs` (pure route logic), `scripts/test-subagent-tool.mjs` (delegation tool behaviour against a stub context), `scripts/test-host-settings.mjs` (Host settings plugin), and `scripts/test-dshgo-ui.mjs` (native panel behaviour).

## Publishing

Releases use npm trusted publishing (OIDC): push a `v*` tag (for example `v2.0.0`) to [github.com/gomisc/dsh-team-workflow](https://github.com/gomisc/dsh-team-workflow); the `publish.yml` workflow runs tests and creates a **staged** release with `npm stage publish` (no npm token). Then approve the staged version on npmjs.com (Staged Packages → Approve, 2FA required). See [PUBLISHING.md](./PUBLISHING.md) for the full release process and trusted-publisher setup.

## License

MIT. See [LICENSE](./LICENSE).

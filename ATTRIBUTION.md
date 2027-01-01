# Attribution

This bundle adapts engineering practices from the following open-source projects.
The original texts are **not copied**: the practices were rewritten and adapted to
Russian role prompts for this agent team. Each source is referenced here for
attribution only.

## Sources and licenses

- **[obra/superpowers](https://github.com/obra/superpowers)** — MIT License.
  Copyright (c) Jesse Vincent / Prime Radiant.
  Source of workflow practices adapted into the team skills (intent/brainstorm
  workflow, spec/plan workflow, TDD/BDD gates, systematic debugging,
  verification before completion, delegation workflow).

- **[google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model)** —
  Apache License 2.0. Copyright the Google LLC contributors.
  Not an officially supported Google product. Source of the EGM (Extra-Generative
  Meta-review) reviewer lenses adapted into the `team-egm-review` skill and the
  `egm-*` reviewer presets. The 5-stage EGM fan-out around the SDD spec and
  plan documents follows the EGM draft of this model.

- **[DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail)** — MIT
  License. Copyright (c) Dietrich Gebert.
  Source of the "lazy senior developer" minimal-diff practices adapted into the
  `team-ponytail` skill.

- **[HughYau/qiushi-skill](https://github.com/HughYau/qiushi-skill)** — MIT
  License. Copyright (c) Hugh Yau.
  Source of the engineering-communication practices (evidence-first reasoning,
  fact / conclusion / unknown separation) adapted into the `team-qiushi` skill.

## Note

All adaptations are original rewrites for the team-workflow roles; no original
text is reproduced here. Each upstream project remains under its own license
(MIT or Apache-2.0) as listed above. This bundle itself is licensed under MIT —
see [LICENSE](LICENSE).

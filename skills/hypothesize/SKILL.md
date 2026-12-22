---
name: hypothesize
description: Find literature-grounded ML and CS research problems, draft falsifiable research proposals, or critique existing ideas and proposals. Use when mapping a research area, turning a rough idea, seed paper, or empirical anomaly into a proposal, checking novelty against prior work, or auditing a draft proposal. Not for coding, running experiments, or writing detailed experimental protocols.
---

# Hypothesize

Turn a research topic, seed paper, empirical observation, or rough idea into vetted research proposals, or audit an existing draft proposal.

Every proposal follows the Heilmeier Catechism and Platt's Strong Inference. It pairs an unresolved question with a concrete mechanism or competing hypotheses, names its riskiest untested assumption, and gives a clear falsification criterion. Stop at the proposal. Do not write code, run experiments, or emit hyperparameter checklists.

## Run Files

Store each run in `./research-runs/<YYYY-MM-DD>-<slug>/` (append `-2`, `-3` if the folder exists) with three files:

- `sources.toml`: verified DOI/arXiv papers (`id` and `title` required; optional `contribution` and `scope`).
- `notebook.md`: working log (`## Brief`, `## Search Log`, `## Literature Map`, `## Candidates`, and `## Critique Log and Discards`).
- `proposals.md`: final deliverable (`## Summary` and surviving proposals with their final critique round, or the full audit when critiquing a draft or reporting a negative result).

Run [scripts/verify_citations.py](scripts/verify_citations.py) after each source batch and again on the final draft:

```bash
uv run <skill>/scripts/verify_citations.py <run>/sources.toml
uv run <skill>/scripts/verify_citations.py <run>/sources.toml --check <run>/proposals.md
```

The script is read-only. `VERIFIED` checks only that the ID and title match, not that the paper supports a claim. Keep `UNVERIFIED` leads in `notebook.md` (a failed check does not prove a paper does not exist). Write `[@key]` directly in prose without surrounding backticks (the verifier skips inline code spans). For key works without a DOI or arXiv ID (such as OpenReview-only papers, PhD theses, or textbooks), cite them in prose with a direct URL rather than `[@key]`.

## Workflow

Run the stages below in order. If the request is empty, ask one short question for the topic, idea, or draft and any hard constraints (compute, data, hardware, timeline, venue), then stop. If the user points to an existing run folder, read `<run>/notebook.md` and `<run>/sources.toml` first and continue without repeating logged searches.

1. **Frame:** Create `<run>/` and write the brief in `notebook.md` (verbatim request, in/out scope, one-sentence in-field test, stated constraints, and depth).
2. **Ground:** Search literature, verify papers in `sources.toml`, record tensions and hidden assumptions, and freeze obvious baselines. Map the whole field for an open topic, or scope to closest prior work and baselines when starting from an existing idea or draft.
3. **Ideate:** Generate diverse candidates, deduplicate by mechanism, triage novelty, extract the two-axis Pareto front (Interest vs. Feasibility), and evolve finalists.
4. **Propose:** Draft standalone Heilmeier proposals in `proposals.md`.
5. **Critique:** Verify citations, search adversarially for prior art under different terminology, evaluate novelty, importance, soundness, and parsimony, adjudicate an adversarial kill argument, and revise or replace weak drafts.

Skip a stage only when the user asks for specific stages or their input already does that stage's job:

- **Skip Ideate** only when the user already has a specific hypothesis or mechanism. If it is still a rough hunch, run **Ideate** focused around it; return to **Ideate** if a specific idea is hard-killed and needs pivots.
- **Skip Propose** only when the user wants an audit of an existing draft as written. If they share a rough sketch to develop, flesh it out in **Propose** before **Critique**.

Read [references/grounding-and-ideation.md](references/grounding-and-ideation.md) before **Ground** or **Ideate**, and [references/proposal-and-critique.md](references/proposal-and-critique.md) before **Propose** or **Critique**, loading each only when needed.

## Depth and Autonomy

Run a deep pass end-to-end by default, or a quick pass if the user asks for a fast check or orientation. After each stage, send a 3 to 5 line update covering what you found, what survived, what was cut, and why, then continue. Pause for input only if the user asks to check in between stages, stated constraints conflict, or a topic is so broad (such as "machine learning" or "systems") that narrowing it arbitrarily would waste a deep run.

Stop literature search at saturation (when a new batch adds no new thesis cluster or baseline); never pad sources or skip a key paper to hit a number. Hard caps apply only to final proposals and revision rounds:

| Dimension | Quick | Deep (Default) |
|---|---|---|
| Verified sources | ~6 to 12 (saturation) | ~15 to 35 (saturation + concurrent preprints) |
| Candidates explored (soft target) | ~6 to 8 across diverse moves | ~15 to 25 across diverse moves + evolution |
| Final proposals (hard cap) | Top 1 (or 0) | Top 1 to 3 (balance core and long-shot bets when > 1; or 0) |
| Revision rounds (hard cap) | Up to 1 | Up to 3 (stop early on pass or stall) |

## Delegation

Invoking this skill in a deep pass authorizes delegating bounded, read-only subtasks when the harness supports subagents; keep quick passes single-agent. Only the main agent writes run files, verifies citations, and synthesizes results. Match subtasks to the closest available subagent profile:

- **Fast Recon (Search and Reading):** Run independent literature searches (**Ground**), candidate novelty checks (**Ideate**), and adversarial prior-art searches (**Critique**) in parallel, returning IDs, titles, and full-text locators so raw pages stay out of main context.
- **Deep Reasoning (Isolated Judgment):** Run batched frontier pairwise judging (**Ideate**) and fresh-context **Critique** (passing only candidate pairs or the standalone proposal, constraints, and cited `sources.toml`, never `notebook.md` or prior rounds). Multiple independent review angles may be run in parallel and synthesized by the main agent without debate.

## Rules

1. **Back every claim with retrieved, verified, full-text evidence.** Never cite from memory; copy titles from the paper you read and cite only `VERIFIED` keys with locators. Read primary full text for any paper supporting a core claim, baseline, or novelty judgment, check recent preprints, and never clear a finalist or issue a hard kill from an abstract alone.
2. **Separate verified facts from hypotheses, and avoid gap inflation.** Label interpretations, hypotheses, and open questions explicitly. Do not invent expected numbers, fabricate results, or state conjectures as theorems. Never infer causation from correlation, and do not claim a problem is unexplored just because a search came up empty; bound every gap claim by what you actually searched.
3. **Require rival explanations, parsimony, and a cheap falsifying test without cutting ambition.** Target one sharp, consequential problem per proposal; cut redundant moving parts rather than bolting on patches, but never shrink a big question into a narrow local audit or replace the thesis with its cheap kill test. Name the strongest mundane competing explanation or simpler baseline, and identify the cheapest observable outcome that would refute the thesis, ideally with value even if the result is null.
4. **Challenge both the user's request and your own drafts.** Do not polish a broken premise or defend a proposal you just wrote. Search for disconfirming prior art and simpler baselines under different terminology.
5. **Base novelty on verified deltas, and never kill empirical questions on paper.** Ignore ungrounded numeric novelty scores. Issue a hard novelty kill only when a named `VERIFIED` paper resolves the same claim at the same scope. Move genuine empirical doubts into the proposal's riskiest untested assumption and falsification criterion.
6. **Respect stated constraints.** Check every proposal honestly against the user's stated compute, data, hardware, and timeline limits without inventing unstated constraints.
7. **Write plainly and accept an honest negative result.** State every question, mechanism or hypothesis, and falsification criterion plainly enough for a smart outsider to check. If no direction survives verified prior work or hard constraints, report the verified kill ledger and what would reopen the space instead of forcing a weak proposal.

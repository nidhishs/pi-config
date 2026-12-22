# Ground and Ideate

## Ground

Build an evidence-backed picture of the field, and lock the obvious baselines, before generating ideas. When starting from an existing idea or draft proposal, scope **Ground** to that idea or draft: verify its citations, closest prior work, rival explanations, and obvious baselines instead of mapping the whole field.

### Search Strategy

Use whichever academic search, preprint, and reading tools are available; prefer primary papers over secondary summaries, and log every search in `notebook.md` (date, tool, query, what changed) so resuming a run skips completed work.

- **Orient First:** Start with a few high-signal overviews (recent surveys, position papers, or landmark papers) to learn the field's vocabulary, dominant thesis clusters, and canonical evaluations. If starting from a seed paper, read it first; if starting from an empirical anomaly, search directly for that failure mode first to check whether it is already diagnosed.
- **Snowball Both Directions:** In a deep pass, follow references backward from anchor papers to uncover foundational assumptions, and trace citing papers forward to see what failed, what superseded them, and where the line stalls.
- **Counter Citation Bias:** Citation-ranked search surfaces older classics and buries brand-new work. Explicitly run recency-filtered searches for recent and concurrent preprints and latest top-venue proceedings.
- **Search Across Terminology and Failure Modes:** Query plain-language mechanism descriptions, alternative subfield jargon, critiques, and negative-result papers rather than only the field's standard buzzwords.

### Three-Pass Reading

Scale reading depth to how much a paper carries weight in your argument (following S. Keshav's three-pass method). Whenever full text is unavailable, record that you only read the abstract.

1. **Pass 1 (Screen):** Read title, abstract, intro, headings, conclusion, and references for every paper passing the in-field test.
2. **Pass 2 (Full Text):** For any paper supporting a core claim, baseline, or novelty judgment, read the full text to inspect figures, central claims, scope boundaries, and limitations, recording section or table locators (`§3.2`, `Table 2`, `Fig. 4`).
3. **Pass 3 (Deep Audit):** In a deep pass, re-derive the central argument of foundational cluster anchors from full text to expose hidden assumptions.

### Source Ledger

Record DOI/arXiv papers as one TOML table per paper in `<run>/sources.toml` with stable unique keys (`si2024`, `si2024b`). Only `id` and the independently observed `title` are required:

```toml
[si2024]
id = "arxiv:2409.04109"
title = "Can LLMs Generate Novel Research Ideas? A Large-Scale Human Study with 100+ NLP Researchers"
contribution = "Compares expert ratings of research ideas from LLMs and human researchers."
scope = "Rates proposed NLP ideas, not the outcomes of completed projects."

[alvesson2011]
id = "doi:10.5465/amr.2011.59330882"
title = "Generating Research Questions Through Problematization"
```

- **Optional Notes:** For important papers, add concise `contribution` (what it establishes) and `scope` (assumptions, boundaries, and abstract-only notes) entries with inline locators. Do not invent limitations; keep cross-paper synthesis in `notebook.md`.
- **Title Mismatches:** Never copy a title from the verifier to force a pass; investigate mismatches against the actual paper (note that arXiv DOIs resolve to the latest version).
- **Citation Syntax:** Cite verified papers in `proposals.md` as `[@si2024]`, `[@si2024, §4]`, or `[@si2024; @alvesson2011]`.

### Working Notebook

Structure `<run>/notebook.md` with clear top-level sections (`## Brief`, `## Search Log`, `## Literature Map`, `## Candidates`, and `## Critique Log and Discards`) so it stays easy to navigate. Under `## Literature Map`, build four parts before **Ideate** (scoping them to the specific idea or draft when not mapping an open field):

- **Field Map and Thesis Clusters:** Explain key concepts plainly on first use. Group papers by shared thesis or claim (not keyword), trace the main chains of ideas (origin -> step changes -> where the line stalls), and flag saturating or contested benchmarks.
- **Tensions and Failure Modes:** Collect conflicting results, measurement mismatches, benchmark failures, recurring review weaknesses, and unexplained anomalies rather than throwaway "future work" notes. Align definitions and scopes first to dissolve false contradictions, and skip fake gaps ("few papers study X", "A and B not combined", or "missing dataset").
- **Hidden Assumptions and Alternatives:** Surface premises the field takes for granted (problem framing, signal vs. noise, proxy metrics, or baseline fairness), citing multiple verified holders with locators. For each, propose a concrete alternative premise (not bare negation) that passes Murray Davis's "That's Interesting!" test: challenging consensus without being obvious or absurd.
- **Frozen Baselines:** Record the obvious baselines, straightforward extensions, or mundane explanations derivable directly from closest prior work (`[@key]`). Locking these upfront stops ideation from pitching routine mashups; every candidate must explain why these simple alternatives fail.

---

## Ideate

Keep all candidates under `## Candidates` in `<run>/notebook.md` as compact entries so the pool stays scannable before **Critique**; expand only frontier and evolved candidates. When starting from a rough hunch or pivoting after a hard kill, scope **Ideate** around neighboring formulations and mechanisms rather than the entire field.

### Candidate Generation

Start from missing capabilities, shared tacit premises across the field, or what breaks next if today's paradigm succeeds, rather than incremental tweaks to recent papers. Spread candidates across these six moves without padding filler ideas, targeting one sharp, consequential problem per candidate:

- **Challenge an Assumption:** Turn a challenged premise shared by the crowd in **Ground** into a concrete alternative or competing hypothesis.
- **Work Backward from a Missing Capability or Next Bottleneck:** Specify a capability the field still cannot achieve despite recent papers (or assume today's paradigm succeeds and identify the next bottleneck), and work backward to the core obstacle.
- **Structural Transfer:** Strip domain nouns from a bottleneck, search and verify distant-field papers in `sources.toml`, and adapt a transferable mechanism.
- **Generalize an Anomaly:** Lift a narrow empirical failure, counterexample, or surprising trick into a unifying principle.
- **Subtract Complexity:** Identify a standard component, heuristic, or assumption that can be removed or fails to carry its weight.
- **Diagnose or Reframe Evaluation:** Question whether the field is measuring the wrong quantity, misattributing a foundational failure mode, overfitting a broken benchmark, or resting on fragile theoretical assumptions.

Record each candidate concisely:

```markdown
### Candidate 1: <Short Title>
- **Question:** <1-sentence problem statement>
- **Mechanism or Hypothesis:** <concrete mechanism, alternative premise, or competing hypotheses>
- **Why Simple Alternatives Fail:** <specific limit of frozen baselines, existing bounds, or mundane explanations>
- **Novelty Triage:** Keep | Sharpen | Kill (closest [@key], or merged into Candidate N)
```

### Deduplication and Novelty Triage

1. **Deduplicate by Mechanism:** When two candidates share the same underlying mechanism under different wording, keep the clearer framing and mark the other as merged into it.
2. **Search Closest Prior Work:** Query field terms, plain-language mechanism terms, and recent preprints for every active candidate; verify new hits in `sources.toml`.
3. **Judge Novelty Fairly:** Evaluate novelty as it looked before the idea was stated. Complexity is not novelty; a clean conceptual shift, subtraction result, formal bridge, or structural transfer can be novel even when its parts are familiar.
4. **Triage Each Candidate:**
   - **Keep:** Clear delta over verified closest work and simple alternatives.
   - **Sharpen:** Close prior work narrows the delta; retain for evolution and state what must be sharpened.
   - **Kill:** Reserved for a hard kill: a named `VERIFIED` source read from full text already solves the same claim at the same scope, or a hard constraint is broken.

In a crowded area where recent preprints already cover a mechanism, **zoom up, not down**: do not sharpen into a narrow local audit between existing papers; either reframe around the shared paradigm flaw or missing capability they all miss, or **Kill** and pivot.

In a deep pass, if novelty triage leaves fewer than two surviving candidates in an open-topic pool, run one fresh generation pass using the killed candidates and their kill reasons as negative examples.

### Pareto Ranking and Evolution

1. **Rank on Two Separate Axes:** Following Uri Alon's Pareto front, never collapse candidates into a single score or rely on ungrounded numeric ratings (such as 1 to 5 novelty scores). Evaluate **Interest** (verified novelty delta, step-change significance if true or null, and 5-to-10-year durability: if today's specific models, benchmarks, and recipes disappear, does the question or principle still matter?) separately from **Feasibility** (conceptual soundness, fast kill-test tractability, and fit with stated constraints).
2. **Extract the Pareto Frontier:** Drop any candidate clearly worse than another survivor on both axes. In a deep pass, compare the surviving frontier and close runners-up pairwise on each axis separately to verify dominance, protecting high-Interest long-shot candidates from being pruned just for perceived risk.
3. **Meta-Review Pool Weaknesses:** In a deep pass, note weaknesses recurring across the candidate pool (such as hidden proxy assumptions, weak separation from simple alternatives, incremental gap-spotting, or fragility to scaling).
4. **Evolve and Re-Triage:** In a deep pass, evolve the top frontier and promising **Sharpen** candidates (noting which candidate each evolved from) by simplifying, sharpening against simple alternatives, or zooming upward past crowded incremental framing. Merge two mechanisms only when they collapse into one unified idea; never glue two independent bets together. Re-triage novelty on every evolved candidate before promoting it.
5. **Select Finalists:** Drop incremental gap-spots and narrow audits before promoting finalists. Pick finalists from the updated frontier, balancing a tractable core bet with an ambitious long-shot when keeping more than one. Preserve all discarded and killed candidates with reasons in `notebook.md`.

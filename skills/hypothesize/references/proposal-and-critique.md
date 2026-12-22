# Propose and Critique

## Propose

Turn each finalist (or supplied idea or rough sketch) into a concise, standalone research proposal in `<run>/proposals.md`, following the Heilmeier Catechism and Platt's Strong Inference. Diagnostic, subtraction, conceptual, and competing-hypothesis proposals are first-class contributions alongside new methods.

Match evidence and framing to the type of claim (or both for hybrid proposals):

- **Empirical Claims (Methods, Systems, Diagnostics, Benchmarks):** State the decisive behavioral separation over simple alternatives or competing hypotheses, flag proxy-to-real gaps (benchmark overfitting, Goodharting, LLM-as-a-judge proxies, or simulation-to-real gaps) and data or evaluation leakage (contamination, split leakage, or privileged information), and skip benchmark matrices or training recipes.
- **Theoretical Claims (Proofs, Bounds, Formal Properties):** Separate conjectures from known theorems, state the exact proof obligation and refuting counterexample, and do not force a train/test framing.

### Proposal Template

```markdown
## Proposal 1: <Short Descriptive Title>

### 1. Problem and Thesis
- **Question:** <One plain-language sentence a smart non-specialist can follow.>
- **Core Thesis:** <One sharp sentence stating the central hypothesis, mechanism, or diagnostic claim, with no invented results.>

### 2. Current Practice and Simple Alternatives
<Concise synthesis of what verified literature establishes [@key, §3] and where understanding or capability breaks down.>
- **Why Simple Alternatives Fail:**
  - **<Alternative 1 name>:** <specific failure mode of a frozen baseline, existing bound, or mundane explanation>
  - **<Alternative 2 name>:** <specific failure mode>

### 3. What Is New
- **Assumption -> Alternative:** <Implicit premise [@key, §2]> -> <Concrete alternative>
- **Core Mechanism or Competing Hypotheses:** <Concrete explanation of how and why the mechanism works, OR the rival explanations being separated under Platt's Strong Inference, including the strongest mundane confound.>

| Closest Work | What It Already Settles | Exact Delta |
|---|---|---|
| [@key] (<short name, year>) | ... | ... |

### 4. Why It Matters and Why Now
- **Impact (If True or Null):** <Who cares, what changes if true, and what we still learn if the hypothesis is refuted or null; note venue or advisor fit if stated.>
- **Why Now:** <Why earlier attempts stalled and what concretely changed; if nothing changed, assume old blockers still hold.>
- **Durability:** <Applying Sutton's Bitter Lesson where relevant: does more compute, data, or stronger base models amplify this contribution, or make it obsolete?>

### 5. Decisive Evidence and Falsifiability
- **What Confirms It:** <The single decisive empirical pattern, proof, diagnostic separation, or identification result needed to convince a skeptical expert.>
- **What Refutes It:** <The concrete observable outcome or counterexample that falsifies the core thesis.>
- **Riskiest Assumption and Cheapest Test:** <The assumption most likely to break, and the cheapest discriminating check to run first.>

### 6. Constraints and Operational Risks
- **Constraint Fit:** <Explicit check against stated compute, data, hardware or external-validation, and timeline limits.>
- **Secondary Risks and Operational Blockers:** <Non-primary open risks and practical stop conditions such as data access or validation bottlenecks.>
```

---

## Critique

Review each proposal in `<run>/proposals.md` on the evidence alone, guarding against both self-preference bias (defending your own draft) and manufactured criticism (inventing flaws when a claim holds). Pass checks plainly whenever the evidence supports them.

When delegating **Critique** in a deep pass, give each isolated reviewer only the standalone proposal, stated constraints, and cited `sources.toml` entries, excluding `notebook.md` and prior critique rounds.

### Evidence and Prior-Art Audit

Verify citations and test the proposal against fresh disconfirming evidence before judging it:

1. **Verify Citations and Claims:** Run `verify_citations.py` against `<run>/proposals.md` to confirm IDs and titles match, then verify from primary full text that each cited paper actually supports the proposal's claims. Fix citation errors at the source without consuming a revision round.
2. **Adversarial Prior-Art Search:** Strip your own framing and search for disconfirming work under alternative subfield terminology, negative results, critiques, and concurrent preprints; add new hits to `sources.toml` and re-verify.
3. **Minimal-Alternative Challenge:** Test whether a simpler baseline tweak, stronger standard model, or direct reduction from known results already captures most of the claimed gain.

### Evaluation Dimensions

Rate each dimension **Pass** (holds cleanly), **Warn** (real non-blocking caveat worth noting), or **Fail** (material flaw requiring revision or kill), quoting exact proposal text for every **Warn** or **Fail**:

- **Grounding and Novelty:** Check whether any named `VERIFIED` source read from full text already settles this claim at the same scope, and whether the proposal separates cleanly from simple alternatives and the minimal-alternative challenge. An active area with a clear delta passes.
- **Importance and Durability:** Apply a 5-to-10-year Test-of-Time bar: if today's specific models, benchmarks, or recipes are superseded, does resolving this question still change how researchers think or build? **Fail** incremental ablations or narrow local audits, and check whether scaling compute, data, or base models amplifies or erases the contribution.
- **Soundness and Falsifiability:** Check conceptual well-posedness, claim-evidence alignment (does the decisive evidence separate the thesis from the strongest confound?), constraint fit, hidden eval or resource traps (leakage, fragile proxies, unavailable data or hardware), and a fast front-loaded kill test for the riskiest assumption. Reserve **Fail** for conceptual flaws (ill-posed, circular, or unfalsifiable claims); treat detailed experimental-protocol refinements (exact baseline engineering, sizing, or tuning budgets) as **Warn** or **Open Risk**.
- **Parsimony:** Ask what breaks if you remove each proposed component, extra assumption, or bundled sub-question; cut redundant moving parts without cutting the paper's core ambition or payoff.

### Kill Argument and Adjudication

Write a brief **Adversarial Kill Argument** assuming the project failed or was rejected, surfacing every plausible flaw, then adjudicate each point strictly:

- **Dismissed:** Already addressed, or generic, out-of-scope, nitpicky, or a misreading; never revise for these.
- **Fixable:** Real, proposal-anchored weakness in scope, alignment, parsimony, or baseline separation that revision can close (e.g., narrow scope when an asymptotic bound settles an idealized case rather than ruling **Fatal**).
- **Open Risk:** Unknown without testing or attempting the proof; never a paper-only kill (e.g., whether a simpler baseline matches it in practice belongs in the proposal's falsifiability check, not **Fatal**).
- **Fatal:** A named `VERIFIED` paper read from full text settles the same claim at the same scope, a core premise is contradicted by verified evidence, or a hard constraint is broken.

### Critique Round Template

Log intermediate rounds and full revision notes under `## Critique Log and Discards` in `<run>/notebook.md`, and keep only each surviving proposal's final round (plus a brief revision note if revised) in `<run>/proposals.md`:

```markdown
### Critique Round <N>

| Check | Result | Finding and Quoted Evidence |
|---|---|---|
| Grounding and Novelty | Pass / Warn / Fail | <concrete finding; quote proposal text on Warn or Fail> |
| Importance and Durability | Pass / Warn / Fail | <...> |
| Soundness and Falsifiability | Pass / Warn / Fail | <...> |
| Parsimony | Pass / Warn / Fail | <...> |

**Adversarial Kill Argument:** <One sharp, grounded paragraph making the strongest case that this proposal is not worth pursuing.>

| Attack Point | Ruling | Rationale and Evidence |
|---|---|---|
| <point 1> | Dismissed / Fixable / Open Risk / Fatal | <rationale with [@key, §3] or quoted text> |

- **Decision:** Pass | Revise | Kill
- **Next Step:** <exact revision, pass promotion, or kill follow-up>
```

### Revision and Routing

| Decision | Trigger | Action |
|---|---|---|
| **Pass** | No **Fail** checks; no **Fatal** or **Fixable** points | Fold the top **Open Risk** into the riskiest assumption and refutation criteria; log secondary risks under constraints. |
| **Revise** | Any **Fail** or **Fixable** point (no **Fatal**) | Cut moving parts or reframe the mechanism without bolting on patches and without shrinking the thesis below the Test-of-Time bar; log revision details in `notebook.md` and recheck, stopping early on pass or stall. |
| **Kill** | Any **Fatal** attack point, or a conceptual soundness flaw only fixable by shrinking into a narrow local audit | Move the killed proposal to `notebook.md` (1-line note in `proposals.md`'s `## Summary`) and promote the next frontier candidate, or pivot via **Ideate** if no pool exists. |

When auditing a user's existing draft, keep their text intact and provide repair edits (**Revise**) or pivot directions (**Kill**) instead of rewriting or archiving it. If zero proposals survive, keep the verified kill audit in `proposals.md`.

### Final Summary

Prepend a concise `## Summary` to `<run>/proposals.md`:

- **Coverage and Kills:** Search date, verified source count, and 1-line notes for any proposals killed by verified prior work (`[@key]`).
- **Comparison Table** *(when > 1 proposal)*: Proposal, bet type (core bet vs. long-shot), one-line thesis, main open risk, and decision.
- **Recommendation:** Which proposal to pursue first and the cheapest initial check; if none survive (or on a draft audit), state what killed them (`[@key]`), the best repair or pivot, and what would reopen the space.

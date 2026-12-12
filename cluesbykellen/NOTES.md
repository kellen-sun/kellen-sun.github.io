# Clues by Kellen — Ideas & Backlog

Running list of future features and mechanics to explore.

## Gameplay & Mechanics
- **Hidden / unknown careers + career statements**:
  - Some suspects start with an unknown career, and clues can make claims *about* careers (e.g. *"Quinn is a medic"*, *"Avery and Bennie have the same career"*, *"There are more coders than tutors"*).
  - **Disagreement → XOR mechanic**: Contradictory career claims from two speakers force at least one to be a criminal; direct negation pairs (*"X is a medic"* vs. *"X is not a medic"*) force an exact **XOR** (one innocent, one criminal) even before X's career is known!
  - **UI question to decide**: Whether players also mark/tag careers (career pencil tags or a career verdict step) or keep Innocent/Criminal as the only required verdict while hidden careers act as intermediate deductions.
  - **Solver note**: Current exact solver enumerates $2^{16} = 65{,}536$ role bitmasks. Adding unknown careers will either keep unknown-career count small (e.g. 2–4 suspects with 2–3 candidate jobs each) or switch to a tiny JS SAT/backtracking solver.
- **Multiple statements per person**:
  - A suspect can hold 2+ statements (either opened together or staggered across the puzzle), all bound to the same truth/lie polarity—disproving *either* statement proves the speaker is a criminal and immediately flips their *other* statement into a guaranteed lie (especially spicy when the two statements touch totally different parts of the board).
- **Conditional (`If P, then Q`) clues**:
  - E.g. *"If Drew is a criminal, then row 4 has at least 2 criminals."* Negating `P → Q` yields **`P AND (not Q)`**, so proving a speaker lied proves *both* halves at once. Fits directly into `holds()`.
- **Unattributed / overheard notes** (Sunday twist):
  - A note pinned to a row or column (*"Someone in row 2 said: 'Column C has an even number of criminals.'"*). If false, row 2 has at least one criminal; if row 2 is all innocent, it must be true. Still fits cleanly in the $2^{16}$ bitmask solver.
- **Triggered / "overheard" mid-game pops**:
  - Clearing person A explicitly unlocks *unmarked* person B's statement (*"Avery overheard Noah say: …"*) instead of popping purely on solve count.
- **Richer job clues & daily cast variety**:
  - Job-vs-job comparisons (*"Bakers and medics have the same number of criminals"*, *"There are more criminal coders than criminal guards"*).
  - Daily randomized / asymmetric job distributions (e.g. 4–5 jobs of sizes 3–5 instead of always 8 pairs) so compound clues (*"Every medic in column D is innocent"*, *"Eric has 2 criminal coder neighbors"*) intersect jobs with grid geometry.
- **Fresh 4×4 spatial clues**:
  - **Center 2×2** (*"There are exactly 2 criminals in the center 4"* — B2, C2, B3, C3).
  - **Diagonals** (*"The main diagonal A1–D4 has an even number of criminals"*).
  - **"Between" clues** (*"Everyone between Avery and Drew is innocent"* — strictly linear cells between two endpoints).
- **Difficulty calibration (refined log-scale model)**:
  - Score each greedy-easiest step by $e_t = k_t^{1.5} \cdot 1.8^{u_t}$ (combinatorial clue search + pruned unverified branching) and aggregate excess effort + peak bottleneck on a log scale ($\ln(1 + \sum(e_t - 1) + 2 \max e_t)$), aiming for ~0.5–0.65 log stdev with right skew toward easier days.

## Speedrun, Replayability & UX Polish
- **Unlimited Practice mode by difficulty tier**: Client-side random seed generator filtered to a chosen tier (`Gentle` / `Moderate` / `Tough` / `Diabolical`) so players can grind anytime without waiting for midnight.
- **Opt-in Speedrun mode + Personal Bests**: Toggle allowing hover + `I` / `C` to mark directly (skipping the verdict modal), plus per-tier PB times in `localStorage` and a **Flawless** badge (0 mistakes, 0 nudges).
- **"Peak deduction" callout on win modal / share card**: Show the day's hardest unavoidable step (e.g. *"Peak deduction: 4 clues (2 unverified)"*) from the difficulty analyzer.
- **Character emojis / icons for roles**: Distinct emoji or minimal glyph per job (`baker`, `coder`, `guard`, `medic`, `pilot`, `poet`, `smith`, `tutor`) for faster visual scanning.
- **Two-branch scratchpad mode**: Lightweight A/B hypothetical mode for tracing two lines from an unverified `"Truth or lie"` statement, with quick revert/commit.
- **Rotating daily character name pool**: Expand beyond 16 fixed names into a larger pool (20–30+ names) that picks 16 alphabetically per day.
- **Mid-game "Share scenario" link**: Encode current `moves` + `pins` into a URL hash (`#s=...`) so players can share the exact board state where they got stuck.

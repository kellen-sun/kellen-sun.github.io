# Clues by Kellen — Ideas & Backlog

Running list of future features and mechanics to explore.

## Gameplay & Mechanics
- **Hidden / unknown careers + career statements**:
  - Some suspects start with an unknown career, and clues can make claims *about* careers (e.g. *"Quinn is a medic"*, *"Avery and Bennie have the same career"*, *"There are more coders than tutors"*).
  - **Disagreement → XOR mechanic**: Contradictory career claims from two speakers force at least one to be a criminal; direct negation pairs (*"X is a medic"* vs. *"X is not a medic"*) force an exact **XOR** (one innocent, one criminal) even before X's career is known!
  - **UI question to decide**: Whether players also mark/tag careers (career pencil tags or a career verdict step) or keep Innocent/Criminal as the only required verdict while hidden careers act as intermediate deductions.
  - **Solver note**: Current exact solver enumerates $2^{16} = 65{,}536$ role bitmasks. Adding unknown careers will either keep unknown-career count small (e.g. 2–4 suspects with 2–3 candidate jobs each) or switch to a tiny JS SAT/backtracking solver.
- **Triggered / "overheard" mid-game pops**:
  - Clearing person A explicitly unlocks *unmarked* person B's statement (*"Avery overheard Noah say: …"*) instead of popping purely on solve count.

## Speedrun, Replayability & UX Polish
- **Unlimited Practice mode by difficulty tier**: Client-side random seed generator filtered to a chosen tier (`Gentle` / `Moderate` / `Tough` / `Diabolical`) so players can grind anytime without waiting for midnight.
- **Opt-in Speedrun mode + Personal Bests**: Toggle allowing hover + `I` / `C` to mark directly (skipping the verdict modal), plus per-tier PB times in `localStorage` and a **Flawless** badge (0 mistakes, 0 nudges).
- **"Peak deduction" callout on win modal / share card**: Show the day's hardest unavoidable step (e.g. *"Peak deduction: 4 clues (2 unverified)"*) from the difficulty analyzer.
- **Character emojis / icons for roles**: Distinct emoji or minimal glyph per job (`baker`, `coder`, `guard`, `medic`, `pilot`, `poet`, `smith`, `tutor`) for faster visual scanning.
- **Two-branch scratchpad mode**: Lightweight A/B hypothetical mode for tracing two lines from an unverified `"Truth or lie"` statement, with quick revert/commit.
- **Rotating daily character name pool**: Expand beyond 16 fixed names into a larger pool (20–30+ names) that picks 16 per day.
- **Mid-game "Share scenario" link**: Encode current `moves` + `pins` into a URL hash (`#s=...`) so players can share the exact board state where they got stuck.

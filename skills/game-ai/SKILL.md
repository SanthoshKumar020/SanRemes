---
name: game-ai
description: "Design, build, debug or tune enemy, NPC or companion behaviour (patrol, chase, flee, pathfinding, state machines, behaviour trees, utility AI) and, separately, language-model features in the game — the game decides, the model only words it."
---

# Game AI

Two different jobs live under one name. Classic game AI (enemies, NPCs,
companions) is fast, free per call and predictable. Language-model
features (open-ended talk, flavor text) are slow, costly and
unpredictable for behaviour — never use a language model to run enemy
behaviour. Keep them apart.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its game-AI workflow and its language-model workflow are both
followed here; the kit's worked examples and engine-version tables are
summarised, and its slash-command trigger is replaced with plain
conversation.

## When to use this skill

- The person asks for an enemy, a guard, a ghost, an NPC that reacts,
  smarter or dumber AI, pathfinding, or "why does the enemy do that".
- The person asks for a talking NPC, generated dialogue, or a
  language-model feature in the game.

## Part A — classic game AI

1. **Frame.** The behaviour in plain words ("ghosts chase you but flee
   your lantern") and how a player should be able to read it on screen.
   Confirm it is in the roadmap Now column and serves a design pillar.
2. **Layers.** Name the perception inputs, the decision options and the
   movement method — built in this order:
   - **Perception:** what does this character know? (sees the player,
     heard a noise, is in light) — distance and angle checks, raycasts or
     line of sight, engine perception components.
   - **Decision:** what does it want to do now?
   - **Movement:** how does it get there? — engine navigation (navmesh,
     agents) or A* on a grid, then steering for smooth motion.
   Keep them separate in code: decision logic reads perception results
   and outputs an intent ("chase", "flee to X"); movement turns the intent
   into velocity. Each layer can then be tested and swapped alone.
3. **Technique.** Pick the simplest that works, and say why in one line:
   scripted/timers for a pattern, not a mind (boss phases, a turret); a
   finite state machine for a handful of clear modes (patrol, chase,
   search, return); hierarchical state machines when an FSM's sub-states
   are shared; behaviour trees for many behaviours with clear priorities
   and fallbacks; utility AI when several options compete on many inputs;
   planners only when characters must chain actions toward goals in
   changing situations (most games do not need them). Start with an FSM.
   Move up only when a named problem appears, and record the move in an
   ADR. Steering behaviours (seek, flee, arrive, separation) and boids
   are a **movement** layer, not a decision technique.
4. **Engine facts.** Read the engine notes. Verify navigation and AI APIs
   against the installed version; label anything unverified.
5. **Pseudocode** of the decision core, then build it engine-free with
   unit tests, tunables in one place, seeded randomness.
6. **Debug view** before the second behaviour: state or scores, path,
   perception range, behind the debug flag.
7. **Wire it** into the engine side (perception in, movement out).
   `check`, `test`, `smoke`. A change is not done until `check` and
   `test` pass.
8. **Scenario check.** Autoplay or scripted run with logged markers, as a
   pair: the bot that plays the design way wins, the cheap way through
   loses. Then a playtest note on fairness and readability.
9. **Report.** Behaviours, where the tunables live, how to open the debug
   view, what still feels off.

### Rules for classic AI

- Decision logic and grid pathfinding are pure functions or plain classes
  with no engine imports, so unit tests run instantly. The engine side
  only gathers perception and applies movement.
- Tunables in one place: sight range, speeds, score weights, timers.
  Never literals inside AI code.
- Deterministic: seed every random choice from a project RNG. A bug you
  can replay is a bug you can fix.
- Budget the cost: decide every few frames or on events, not every frame
  for every character; spread path searches across frames when there are
  many agents. Measure first.
- Readable on screen: every state or top action shows in animation,
  colour, sound or a speech bubble. If players cannot read it, they
  experience it as random or unfair. The tell is half the design.
- An AI that is always aimed erases cover and positioning. Make aiming a
  state with a visible tell (a turret swing, a wind-up); that moment is
  the player's advantage and their cue.
- Sight and a clear shot are different checks. An agent that sees past an
  edge but cannot hit will wait forever: pick spots by the shot, not by
  the view.
- When the mechanic is a toggle, test three bots: always on, always off,
  and used well, on one shared movement brain. "Used well" must beat
  both; if it only beats one, the toggle is a rule, not a choice.
- A defensive window must be shorter than the attack's telegraph, or
  raising it early works as well as timing it, and the skill meant to be
  tested disappears.
- A chase that never ends makes any mistake fatal. Give pursuers a limit
  (they tire, lose interest, return) and make getting caught cost time
  rather than the run.
- AI that is perfect — instant reactions, perfect aim — feels like
  cheating. Add reaction delays and misses on purpose.

### Testing classic AI

- Unit tests for the decision core: given these inputs, this state or
  score wins. One test per rule you would hate to break.
- Pathfinding tests on tiny hand-made grids: straight line, around a wall,
  no path, start equals goal.
- Scenario run as a pair (above). Play many seeds and assert a gap, not
  one seed and not an exact count.
- Saboteur mode: the same bot, told to break the game instead of win it —
  arbitrage loops, softlocks, rewards paid twice, places it cannot leave.
  Run it at each milestone; every find becomes a regression test.
- Every hand-made level passes its own pair: its intended solution wins,
  sloppy copies of that solution still win, and a library of lazy generic
  answers loses.
- Playtest for fairness: a catch the player could not see coming is a bug,
  whatever the code says. Bots can show a milestone is no worse than the
  last one; only a person can say it is fun.

## Part B — language models in the game

Use a language model only where it adds something classic code cannot
(open-ended talk, flavor text, a character that answers anything). Do not
use one for enemy behaviour, pathfinding, game rules, scoring, quest
logic, or anything that must be fair or repeatable. **The game decides,
the model only words it.**

Training a model from scratch is not a game-dev task: published numbers
put small-model pretraining at hundreds of thousands of GPU-hours. What
you can do instead, in order of effort: prompt a public small model
(free, works today, enough for nearly every game); give it examples and
force its output shape (a grammar or JSON schema); fine-tune an existing
1–4B model with LoRA when prompting truly is not enough (a consistent
voice, the game's vocabulary) — record that in an ADR.

### Cloud or local

| | Cloud API | Local small model (shipped with the game) |
|---|---|---|
| Quality | Best | Good for short, guided lines |
| Cost | Per call, grows with players | Zero per call; bigger download |
| Latency | Network round trip, typically seconds | Depends on the player's hardware |
| Offline | No | Yes |
| Keys and servers | You must run a server | None |
| Privacy | Player text goes to a third party: privacy policy needed | Stays on the device |

### Cloud route rules

1. **Never put the API key in the game.** Not in web code, not in a
   desktop build, not in a build-time variable, not "obfuscated". The game
   calls **your server**, the server holds the key in an environment
   variable and calls the model.
2. **Your server enforces limits:** per-player request rate, input length,
   output tokens, a daily spend cap. A rate-limit response means slow down
   and honour the retry delay; a spend-cap hit also returns a rate-limit
   response and retrying does not help until the cap resets.
3. **Every call has a fallback:** a timeout (a few seconds) and canned
   lines when the server is down, the cap is hit, or the player is
   offline. The game must stay playable.
4. **Guardrails:** a system prompt that fixes the character and topic,
   input length limits, and an output check before display. Players will
   try to make your NPC say anything; assume they succeed sometimes and
   keep the blast radius at "a weird line of text". When a model's output
   feeds the rules (an intent label), treat it like a button press the
   player may fake: bound what one label can do.
5. **Policies:** tell players they are talking to AI; products for minors
   have extra duties (age checks, moderation). On a store, live-generated
   content needs a description of your guardrails in the content survey.
6. **Keys leak anyway:** keep `.env` out of git, run the publish scan, and
   if a key ever reaches a repo or a build, revoke it at the provider
   first.
- Prototype exception: to try a cloud feature on your own machine before
  building the server, the game may read **the player's own key** from an
  environment variable at runtime. Nothing is in the build, every player
  pays for their own use, and without a key the feature is off and the
  game plays as before. Rules 3 to 6 still apply. It is not a release
  design: a released game cannot ask every player for a key.

### Local route rules

- Pick a model by license first: the weights ship to every player, so the
  license matters more than the benchmark. Prefer Apache-2.0 or MIT
  small instruct models; check any custom or community license's duties
  (attribution, "Built with" display, derivative naming) before shipping.
- Sizing rule of thumb: a 4-bit quantized model takes very roughly half a
  gigabyte per billion parameters on disk and in memory, so 1–2B models
  are the realistic start for a game that also renders. Measure on your
  minimum spec.
- Ship it like an asset: log the model in `docs/ASSET_LOG.md` (type
  `model`, AI-assisted `live`), keep its license text in
  `docs/licenses/`, and add a first-run download with progress and a size
  warning if you do not bundle it.

### Patterns that work

- **Game state in, words out.** Build the prompt from facts the game owns
  (mood, quest stage, what the player did); the model writes the line. It
  never changes health, inventory or quest flags directly.
- **Force the output shape:** a grammar or JSON schema, then validate in
  code and fall back on failure. Describe the format in the prompt too
  and keep schemas simple — some runtimes silently skip schema features.
- **Keep it short:** small context, one or two sentences out, a token cap.
  Stream the text if the engine allows.
- **Cache and reuse:** identical situations can reuse a line;
  pre-generate barks during loading when you can.
- **Stay in character:** a fixed system prompt per character plus a few
  example lines beats long instructions.

### Testing language-model features

- Every prompt has a canned fallback that plays when the model is
  unreachable, slow, or returns garbage.
- Test the fallback path, not just the happy path: kill the server, cap
  the spend, feed hostile input, and confirm the game stays playable and
  nothing leaks past the guardrails.
- Log model failures with the same severity as a bug: a silent NPC is a
  bug, not a shrug.

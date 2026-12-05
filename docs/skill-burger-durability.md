# Skill Burger durability

A Skill Burger run is checkpointed: after every step that completes, the run's
state (step results so far) is saved to one file in
`<dataDir>/skill-burger-runs/<id>.json`, next to the files paused runs already
used. A run that pauses for the bot, or stops on a failed step, is saved the
same way, with what it is waiting on.

## What survives a restart

- A run cut off mid-run (the app closed, the server died) keeps everything its
  completed steps produced. At startup, recovery marks such checkpoints
  `interrupted` and lists them in the burger's run history; the run goes on
  from the first step with no result, and no completed step runs twice.
- A run that pauses for the bot or for teammates, or stops on a failed step,
  resumes the same way it always did, from the step it stopped at.
- A run that finishes, or is stopped, leaves no checkpoint file behind.

## Resume rules

- A checkpoint of a run still going can't be taken: its run owns it until it
  pauses, fails, finishes, or a restart marks it interrupted. Resume is
  take-once, only by the bot that started the run, and only within a day.
- A run that ran past its time limit is saved as failed, so the bot can resume
  it from that step with a fresh budget, like any failed step.

## Limits

- A step cut off mid-execution may have partly run; resume runs it again, so
  side-effecting steps should be idempotent where it matters.
- Burgers have no triggers: a run starts only from a bot's turn. There is no
  approval step kind either — the per-step check is the bot verifying a result,
  not a human approving before side effects continue.

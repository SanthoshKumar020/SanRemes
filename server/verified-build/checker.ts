// A small explicit-state checker with no dependencies. A model gives the
// start state, the steps with their preconditions and postconditions, the
// invariants and the liveness lines. Each step calls the project's own
// function. The checker visits every reachable state and checks the
// invariants on each, runs the real function on every allowed and every
// refused case, and prints the shortest steps to a failure. If the search
// stops at a limit it says BOUNDED and decides no liveness line.

export type CheckLevel = "exhaustive" | "bounded";

export interface CheckAction<S> {
  name: string;
  params?: unknown[];
  pre: (state: S, param: unknown) => boolean;
  apply: (state: S, param: unknown) => S;
  post?: (before: S, param: unknown, after: S) => string | null;
}

export interface CheckInvariant<S> {
  name: string;
  check: (state: S) => string | null;
}

export interface CheckLiveness<S> {
  name: string;
  target: (state: S) => boolean;
  assumption: string;
}

export interface CheckModel<S> {
  initial: S;
  actions: CheckAction<S>[];
  invariants: CheckInvariant<S>[];
  liveness: CheckLiveness<S>[];
  isTerminal?: (state: S) => boolean;
  stateLimit?: number;
}

export interface CheckFailure {
  kind: "invariant" | "guard" | "postcondition" | "deadlock" | "liveness";
  message: string;
  steps: string[];
}

export interface CheckResult {
  level: CheckLevel;
  visited: number;
  failure: CheckFailure | null;
  deadlocks: string[][];
  unreachableActions: string[];
  liveness: { name: string; decided: boolean }[];
}

const DEFAULT_STATE_LIMIT = 100_000;

function stepLabel(action: { name: string; params?: unknown[] }, param: unknown): string {
  return action.params === undefined ? action.name : `${action.name}(${JSON.stringify(param)})`;
}

function sameState<S>(a: S, b: S): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function checkModel<S>(model: CheckModel<S>): CheckResult {
  const stateLimit = model.stateLimit ?? DEFAULT_STATE_LIMIT;
  const keyOf = (state: S): string => JSON.stringify(state);
  const seen = new Map<string, { state: S; path: string[] }>();
  const edges = new Map<string, string[]>();
  const queue: string[] = [];
  const usedActions = new Set<string>();
  const deadlocks: string[][] = [];
  let failure: CheckFailure | null = null;
  let bounded = false;

  const startKey = keyOf(model.initial);
  seen.set(startKey, { state: model.initial, path: [] });
  queue.push(startKey);

  const invariantFailure = (state: S, path: string[]): CheckFailure | null => {
    for (const invariant of model.invariants) {
      const problem = invariant.check(state);
      if (problem !== null) return { kind: "invariant", message: problem, steps: path };
    }
    return null;
  };

  failure = invariantFailure(model.initial, []);
  let head = 0;
  while (head < queue.length && failure === null && !bounded) {
    const key = queue[head];
    head += 1;
    const { state, path } = seen.get(key) as { state: S; path: string[] };
    const nextKeys: string[] = [];
    edges.set(key, nextKeys);
    let enabled = 0;
    for (const action of model.actions) {
      const params = action.params ?? [undefined];
      for (const param of params) {
        if (model.isTerminal?.(state) === true) continue;
        if (!action.pre(state, param)) {
          try {
            const refused = action.apply(state, param);
            if (!sameState(state, refused)) {
              failure = {
                kind: "guard",
                message: `${action.name} accepts what its precondition forbids`,
                steps: [...path, stepLabel(action, param)],
              };
              break;
            }
          } catch {
            // A throw is a refusal, which is what the precondition asks for.
          }
          continue;
        }
        enabled += 1;
        let next: S;
        try {
          next = action.apply(state, param);
        } catch (error) {
          failure = {
            kind: "postcondition",
            message: `${action.name} throws on an allowed case: ${error instanceof Error ? error.message : String(error)}`,
            steps: [...path, stepLabel(action, param)],
          };
          break;
        }
        usedActions.add(action.name);
        const nextPath = [...path, stepLabel(action, param)];
        const nextKey = keyOf(next);
        nextKeys.push(nextKey);
        const found = invariantFailure(next, nextPath);
        if (found !== null) {
          failure = found;
          break;
        }
        if (action.post) {
          const problem = action.post(state, param, next);
          if (problem !== null) {
            failure = { kind: "postcondition", message: problem, steps: nextPath };
            break;
          }
        }
        if (!seen.has(nextKey)) {
          if (seen.size >= stateLimit) {
            bounded = true;
            break;
          }
          seen.set(nextKey, { state: next, path: nextPath });
          queue.push(nextKey);
        }
      }
      if (failure !== null || bounded) break;
    }
    if (failure === null && !bounded && enabled === 0 && model.isTerminal?.(state) !== true) {
      deadlocks.push(path);
    }
  }

  const unreachableActions = model.actions
    .map((action) => action.name)
    .filter((name) => !usedActions.has(name));

  const liveness = model.liveness.map((line) => {
    if (bounded) return { name: line.name, decided: false };
    const targets = [...seen.keys()].filter((key) =>
      line.target((seen.get(key) as { state: S }).state),
    );
    const canReach = new Set<string>(targets);
    const reverse = new Map<string, string[]>();
    for (const [from, tos] of edges) {
      for (const to of tos) {
        const list = reverse.get(to) ?? [];
        list.push(from);
        reverse.set(to, list);
      }
    }
    const stack = [...targets];
    while (stack.length > 0) {
      const key = stack.pop() as string;
      for (const from of reverse.get(key) ?? []) {
        if (!canReach.has(from)) {
          canReach.add(from);
          stack.push(from);
        }
      }
    }
    return { name: line.name, decided: [...seen.keys()].every((key) => canReach.has(key)) };
  });

  const livenessFailure = liveness.find((line) => !line.decided);
  if (failure === null && livenessFailure !== undefined && !bounded) {
    const line = model.liveness.find((candidate) => candidate.name === livenessFailure.name) as CheckLiveness<S>;
    failure = {
      kind: "liveness",
      message: `${line.name}: some reachable state cannot reach the target (${line.assumption})`,
      steps: [],
    };
  }

  return {
    level: bounded ? "bounded" : "exhaustive",
    visited: seen.size,
    failure,
    deadlocks,
    unreachableActions,
    liveness,
  };
}

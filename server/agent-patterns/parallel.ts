/** One unit of work for the fan-out: an id for the result row and the work itself. */
export interface FanOutTask<T> {
  id: string;
  run: () => Promise<T>;
  /** Milliseconds after which the task counts as timed out. The run itself is not cancelled. */
  timeoutMs?: number;
}

export interface FanOutResult<T> {
  id: string;
  status: "fulfilled" | "rejected" | "timeout";
  value?: T;
  error?: string;
}

export interface FanOutSummary<T> {
  results: FanOutResult<T>[];
  succeeded: number;
  failed: number;
}

/** Runs every task and settles every one: a single failure never takes the rest down. */
export async function fanOut<T>(
  tasks: readonly FanOutTask<T>[],
  options?: { concurrency?: number },
): Promise<FanOutSummary<T>> {
  const concurrency = Math.max(1, Math.floor(options?.concurrency ?? tasks.length) || 1);
  const results: FanOutResult<T>[] = [];
  let next = 0;

  const runOne = async (task: FanOutTask<T>): Promise<FanOutResult<T>> => {
    try {
      const value = task.timeoutMs === undefined
        ? await task.run()
        : await withTimeout(task.run(), task.timeoutMs);
      return { id: task.id, status: "fulfilled", value };
    } catch (error) {
      if (error instanceof FanOutTimeout) return { id: task.id, status: "timeout", error: `timed out after ${task.timeoutMs}ms` };
      return { id: task.id, status: "rejected", error: error instanceof Error ? error.message : String(error) };
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= tasks.length) return;
      results[index] = await runOne(tasks[index]!);
    }
  });
  await Promise.all(workers);
  const succeeded = results.filter((result) => result.status === "fulfilled").length;
  return { results, succeeded, failed: results.length - succeeded };
}

class FanOutTimeout extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise.finally(() => {
      if (timer !== undefined) clearTimeout(timer);
    }),
    new Promise<T>((_resolve, reject) => {
      timer = setTimeout(() => reject(new FanOutTimeout()), ms);
    }),
  ]);
}

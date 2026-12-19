export interface CheckResult { name: string; passed: boolean; detail: string; }
export interface ReflexionOutcome<T> { value: T; iterations: number; passed: boolean; history: Array<{ iteration: number; issues: string[] }>; }
/** Bounded Reflexion loop grounded in external checks, not self-opinion:
 * produce -> verify with real checks -> feed issues back -> retry, max N. */
export async function reflexionLoop<T>(
  produce: (issues: string[], iteration: number) => Promise<T>,
  verify: (value: T) => Promise<CheckResult[]> | CheckResult[],
  maxIterations = 3,
): Promise<ReflexionOutcome<T>> {
  const history: ReflexionOutcome<T>["history"] = [];
  let issues: string[] = [];
  let value!: T;
  for (let i = 1; i <= maxIterations; i++) {
    value = await produce(issues, i);
    const checks = await verify(value);
    issues = checks.filter((c) => !c.passed).map((c) => `${c.name}: ${c.detail}`);
    history.push({ iteration: i, issues });
    if (!issues.length) return { value, iterations: i, passed: true, history };
  }
  return { value, iterations: maxIterations, passed: false, history };
}

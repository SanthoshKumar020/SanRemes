import { useRegistry, type RegistryEntry } from "@/lib/registry";
import { REGISTRY_STRINGS as S } from "@/lib/registry-strings";

function sourceLabel(entry: RegistryEntry): string {
  if (entry.source === "builtin") return S.builtin;
  if (entry.source === "bundled") return S.bundled;
  return S.userAdded;
}

function entryRow(entry: RegistryEntry) {
  const meta = [
    `${S.version}${entry.version}`,
    sourceLabel(entry),
    ...(entry.dependsOn.length > 0
      ? [`${S.dependsOn} ${entry.dependsOn.map((dep) => `${dep.id} ${dep.version}`).join(", ")}`]
      : []),
  ].join(" · ");
  return (
    <li key={`${entry.kind}:${entry.id}`} className="flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2 hover:bg-ink/[0.06]">
      <span className="min-w-0 flex-1">
        <span dir="auto" className="block truncate text-[13px] font-medium leading-[18px] text-ink">{entry.name}</span>
        {entry.description && (
          <span dir="auto" className="block truncate text-[12px] leading-4 text-ink-secondary">{entry.description}</span>
        )}
        <span className="block truncate text-[12px] leading-4 text-ink-tertiary">{meta}</span>
      </span>
    </li>
  );
}

/** The registry, read-only: what is installed, at which version, and what
 * does not line up. No edit, install or delete controls live here. */
export function RegistryLibrary() {
  const { entries, problems, loading, error, refresh } = useRegistry();
  if (loading) {
    return <p className="text-[13px] leading-[18px] text-ink-secondary">Loading…</p>;
  }
  if (error) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-[13px] leading-[18px] text-danger">{S.loadFailed}</p>
        <button type="button" className="ui-button touch:min-h-10" onClick={() => refresh()}>{S.retry}</button>
      </div>
    );
  }
  const systems = entries.filter((entry) => entry.kind === "system");
  const skills = entries.filter((entry) => entry.kind === "skill");
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-[17px] font-semibold leading-6 text-ink">{S.registryTitle}</h2>
      <p className="text-[13px] leading-[18px] text-ink-secondary">{S.registryIntro}</p>
      {problems.length > 0 ? (
        <div className="flex flex-col gap-1 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2">
          <p className="text-[13px] font-medium leading-[18px] text-ink">{S.problemsHeading}</p>
          {problems.map((problem, index) => (
            <p key={`${problem.entryId}:${index}`} className="text-[13px] leading-[18px] text-ink-secondary">{problem.detail}</p>
          ))}
        </div>
      ) : (
        <p className="text-[13px] leading-[18px] text-ink-secondary">{S.healthy}</p>
      )}
      {entries.length === 0 ? (
        <p className="text-[13px] leading-[18px] text-ink-secondary">{S.empty}</p>
      ) : (
        <>
          {systems.length > 0 && (
            <section aria-label={S.systemsHeading}>
              <h3 className="px-3 pb-1 text-[12px] font-medium leading-4 text-ink-tertiary">{S.systemsHeading}</h3>
              <ul className="flex flex-col">{systems.map(entryRow)}</ul>
            </section>
          )}
          {skills.length > 0 && (
            <section aria-label={S.skillsHeading}>
              <h3 className="px-3 pb-1 text-[12px] font-medium leading-4 text-ink-tertiary">{S.skillsHeading}</h3>
              <ul className="flex flex-col">{skills.map(entryRow)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

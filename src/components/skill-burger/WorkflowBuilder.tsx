import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

import { caseOf, workflowSchema, type Workflow } from "../../../shared/skill-burger/format";
import { reorderWorkflowSteps, type ReorderError } from "../../../shared/skill-burger/reorder";
import { t } from "@/lib/i18n";
import { readBurgerWorkflow, reorderBurger, runBurgerIn, type SavedWorkflow } from "@/lib/skill-burger";
import { ApiError } from "@/state/api";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { LayerIcon } from "./SkillBurger";
import { RunWithInputs } from "./RunInputs";

const reorderProblem = (error: ReorderError) => t(error === "invalid-order" ? "skillBurger.builder.moveBlocked" : "skillBurger.builder.moveFailed");

/** One saved workflow as a readable sequence of steps: each step a numbered node on a line, moved with its up and
 * down buttons and saved in its new order, and run from here. A step that belongs to a case of a decide step stays
 * after that decide step: a move that would break the order is refused, not saved. */
export function WorkflowBuilder({ skill, onClose }: { skill: SavedWorkflow; onClose: () => void }) {
  const dispatch = useStoreDispatch();
  const bot = useStoreSelector((state) => (skill.botId ? state.bots.find((candidate) => candidate.id === skill.botId) : undefined));
  const runner = useStoreSelector((state) => bot ?? state.bots.find((candidate) => !candidate.hidden));
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [sha256, setSha256] = useState(skill.sha256);
  const [loadFailed, setLoadFailed] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const [problem, setProblem] = useState("");
  const canChange = skill.canChange !== false;

  useEffect(() => {
    let current = true;
    setWorkflow(null);
    setLoadFailed(false);
    setDirty(false);
    setSaved(false);
    setStale(false);
    setProblem("");
    setSha256(skill.sha256);
    void readBurgerWorkflow(skill)
      .then((read) => { if (current) { const checked = workflowSchema.safeParse(read); if (checked.success) setWorkflow(checked.data); else setLoadFailed(true); } })
      .catch(() => { if (current) setLoadFailed(true); });
    return () => { current = false; };
  }, [skill.name, skill.sha256]);

  const move = (from: number, to: number) => {
    if (!workflow || !canChange) return;
    const moved = reorderWorkflowSteps(workflow, from, to);
    if ("error" in moved) { setProblem(reorderProblem(moved.error)); return; }
    setWorkflow(moved.workflow);
    setDirty(true);
    setSaved(false);
    setProblem("");
  };

  const save = async () => {
    if (!workflow || !dirty) return;
    setSaving(true);
    setProblem("");
    try {
      const next = await reorderBurger({ name: skill.name, sha256 }, workflow);
      setSha256(next.sha256);
      setDirty(false);
      setSaved(true);
      setStale(false);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) setStale(true);
      else setProblem(cause instanceof Error && cause.message ? cause.message : t("skillBurger.builder.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const reload = () => {
    setStale(false);
    setProblem("");
    void readBurgerWorkflow(skill)
      .then((read) => { const checked = workflowSchema.safeParse(read); if (checked.success) { setWorkflow(checked.data); setDirty(false); setSaved(false); } else setLoadFailed(true); })
      .catch(() => setLoadFailed(true));
  };

  if (loadFailed) {
    return (
      <section role="alert" className="px-6 py-16 text-center">
        <p className="text-[14px] text-ink-secondary">{t("skillBurger.builder.loadFailed")}</p>
        <button type="button" className="ui-button mt-4" onClick={onClose}>{t("common.back")}</button>
      </section>
    );
  }
  if (!workflow) {
    return <p role="status" className="px-6 py-16 text-center text-[14px] text-ink-secondary">{t("skills.loading")}</p>;
  }

  const decideLabel = (id: string) => workflow.steps.find((step) => step.id === id)?.label ?? id;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-6">
      <div className="flex min-w-0 flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 dir="auto" className="line-clamp-2 text-[16px] font-semibold leading-[21px] text-ink">{workflow.summary}</h2>
          <p className="mt-0.5 truncate font-mono text-[12px] text-ink-tertiary">{skill.name}</p>
          <p className="mt-1 text-[12px] text-ink-secondary">{workflow.steps.length === 1 ? t("skillBurger.layersOne") : t("skillBurger.layersMany", { count: workflow.steps.length })}</p>
        </div>
        {runner && <RunWithInputs skill={skill} onRun={(inputs) => runBurgerIn(dispatch, runner, skill.name, inputs)} className="ui-button ui-button-md shrink-0" />}
      </div>
      <ol aria-label={t("skillBurger.layers")} className="flex flex-col">
        {workflow.steps.map((step, index) => {
          const on = caseOf(step);
          return (
            <li key={step.id} data-workflow-step={step.id} className="flex min-w-0 gap-3">
              <span aria-hidden="true" className="flex w-7 shrink-0 flex-col items-center">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-hairline bg-card text-[12px] font-semibold text-ink-secondary">{index + 1}</span>
                {index < workflow.steps.length - 1 && <span className="w-px flex-1 bg-hairline" />}
              </span>
              <div className="mb-3 flex min-w-0 flex-1 items-start gap-2 rounded-2xl border border-hairline bg-card p-3">
                <span className="mt-0.5 shrink-0"><LayerIcon kind={step.kind} app={step.kind === "app" ? step.app : undefined} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium leading-[19px] text-ink">{step.label}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-ink-tertiary">
                    {step.kind === "ai" && <span>{t("skillBurger.aiTag")}</span>}
                    {on && <span>{t("skillBurger.builder.case", { decide: decideLabel(on.decide), case: on.case })}</span>}
                    {step.kind === "decide" && <span>{t("skillBurger.builder.decides", { cases: step.cases.join(", ") })}</span>}
                  </p>
                </div>
                <span className="flex shrink-0 flex-col">
                  <button type="button" disabled={!canChange || index === 0} aria-label={t("skillBurger.builder.moveUp", { label: step.label })}
                    onClick={() => move(index, index - 1)} className="flex size-7 items-center justify-center rounded-lg text-ink-secondary hover:bg-raised hover:text-ink disabled:opacity-30">
                    <ChevronUp size={16} aria-hidden="true" />
                  </button>
                  <button type="button" disabled={!canChange || index === workflow.steps.length - 1} aria-label={t("skillBurger.builder.moveDown", { label: step.label })}
                    onClick={() => move(index, index + 1)} className="flex size-7 items-center justify-center rounded-lg text-ink-secondary hover:bg-raised hover:text-ink disabled:opacity-30">
                    <ChevronDown size={16} aria-hidden="true" />
                  </button>
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        {canChange && (
          <button type="button" disabled={!dirty || saving} onClick={() => void save()} className="ui-button ui-button-md">
            {saving ? t("skillBurger.saving") : t("skillBurger.builder.saveOrder")}
          </button>
        )}
        {dirty && (
          <button type="button" onClick={() => { setWorkflow(null); reload(); }} className="ui-button ui-button-md">
            {t("skillBurger.builder.discard")}
          </button>
        )}
        {saved && !dirty && <p role="status" className="text-[13px] text-ink-secondary">{t("skillBurger.builder.saved")}</p>}
      </div>
      {stale && (
        <p role="alert" className="text-[13px] text-danger">
          {t("skillBurger.builder.stale")}{" "}
          <button type="button" onClick={reload} className="font-medium text-accent-text underline">{t("skillBurger.builder.reload")}</button>
        </p>
      )}
      {problem && <p role="alert" className="text-[13px] text-danger">{problem}</p>}
    </div>
  );
}

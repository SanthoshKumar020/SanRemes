import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";

import { useModalDialog } from "@/hooks/use-modal-dialog";
import { cn } from "@/lib/cn";
import { isValidToolSelector, type SystemInput, type SystemRecord } from "@/lib/systems";
import { SYSTEMS_STRINGS as S } from "@/lib/systems-strings";
import { useStore } from "@/state/store";
import { Select } from "./Select";
import { Segmented, type SegmentOption } from "./bot-panel/rows";
import type { SystemContextKind, SystemContextSource } from "../../shared/systems.ts";
import { newSystemInput } from "../../shared/systems.ts";

const FIELD_LABEL = "mb-1 block text-[13px] font-medium leading-[18px] text-ink";
const FIELD_INPUT = "w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[13px] leading-[18px] text-ink outline-none focus:border-focus";
const CONTEXT_KINDS: SystemContextKind[] = ["project", "file", "note"];

function contextKindLabel(kind: SystemContextKind): string {
  return kind === "project" ? S.contextKindProject : kind === "file" ? S.contextKindFile : S.contextKindNote;
}

export function SystemsBuilder({ initial, onSave, onClose }: {
  initial?: SystemRecord;
  onSave: (input: SystemInput) => Promise<void>;
  onClose: () => void;
}) {
  const { state } = useStore();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalDialog(dialogRef, onClose);
  const [draft, setDraft] = useState<SystemInput>(() => initial
    ? {
        name: initial.name,
        description: initial.description,
        objective: initial.objective,
        instructions: initial.instructions,
        contextSources: initial.contextSources.map((source) => ({ ...source })),
        outputFormat: initial.outputFormat.kind === "json" ? { kind: "json", schema: initial.outputFormat.schema } : { kind: "text" },
        allowedTools: [...initial.allowedTools],
        ...(initial.model ? { model: { ...initial.model } } : {}),
      }
    : newSystemInput());
  const [toolDraft, setToolDraft] = useState("");
  const [toolError, setToolError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const instances = state.instances ?? [];
  const modelInstance = instances.find((instance) => instance.instanceId === draft.model?.instanceId);
  const modelOptions = modelInstance?.models.options ?? [];
  const schemaValid = draft.outputFormat.kind === "text"
    || (() => { try { JSON.parse(draft.outputFormat.schema); return true; } catch { return false; } })();
  const canSave = draft.name.trim().length > 0 && schemaValid && !saving;

  const patch = (next: Partial<SystemInput>) => setDraft((current) => ({ ...current, ...next }));

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setSaveError("");
    try {
      await onSave(draft);
    } catch {
      setSaveError(S.saveFailed);
      setSaving(false);
    }
  };

  const addTool = () => {
    const selector = toolDraft.trim();
    if (!selector) return;
    if (!isValidToolSelector(selector)) {
      setToolError(S.toolsHint);
      return;
    }
    setToolError("");
    setToolDraft("");
    if (!draft.allowedTools.includes(selector)) patch({ allowedTools: [...draft.allowedTools, selector] });
  };

  const updateSource = (index: number, next: Partial<SystemContextSource>) => {
    patch({
      contextSources: draft.contextSources.map((source, at) => (at === index ? { ...source, ...next } : source)),
    });
  };

  const formatOptions: SegmentOption<"text" | "json">[] = [
    { value: "text", label: S.outputText },
    { value: "json", label: S.outputJson },
  ];

  return (
    <div className="ui-scrim fixed inset-0 z-[60] flex items-center justify-center p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={initial ? S.editTitle : S.createTitle}
        className="ui-modal animate-pop-in flex max-h-[min(720px,calc(100dvh-32px))] w-[560px] max-w-full flex-col overflow-hidden text-left outline-none motion-reduce:animate-none">
        <div className="flex h-[52px] shrink-0 items-center justify-between pl-4 pr-3">
          <h2 className="text-[14px] font-semibold leading-[22px] text-ink">{initial ? S.editTitle : S.createTitle}</h2>
          <button type="button" onClick={onClose} aria-label="Close" title="Close"
            className="flex size-7 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-ink/[0.06] hover:text-ink">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="ui-modal-divider shrink-0" />
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 [scrollbar-width:thin]">
          <div>
            <label className={FIELD_LABEL} htmlFor="system-name">{S.nameLabel}</label>
            <input id="system-name" className={FIELD_INPUT} value={draft.name} placeholder={S.namePlaceholder}
              onChange={(event) => patch({ name: event.currentTarget.value })} />
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="system-description">{S.descriptionLabel}</label>
            <input id="system-description" className={FIELD_INPUT} value={draft.description} placeholder={S.descriptionPlaceholder}
              onChange={(event) => patch({ description: event.currentTarget.value })} />
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="system-objective">{S.objectiveLabel}</label>
            <textarea id="system-objective" className={cn(FIELD_INPUT, "min-h-[64px] resize-y")} value={draft.objective}
              placeholder={S.objectivePlaceholder} onChange={(event) => patch({ objective: event.currentTarget.value })} />
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="system-instructions">{S.instructionsLabel}</label>
            <textarea id="system-instructions" className={cn(FIELD_INPUT, "min-h-[120px] resize-y")} value={draft.instructions}
              placeholder={S.instructionsPlaceholder} onChange={(event) => patch({ instructions: event.currentTarget.value })} />
          </div>
          <div>
            <span className={FIELD_LABEL}>{S.contextLabel}</span>
            <p className="mb-2 text-[12px] leading-4 text-ink-tertiary">{S.contextHint}</p>
            <div className="flex flex-col gap-2">
              {draft.contextSources.map((source, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Select aria-label={S.contextLabel} value={source.kind}
                    onChange={(event) => updateSource(index, { kind: event.currentTarget.value as SystemContextKind })}>
                    {CONTEXT_KINDS.map((kind) => (
                      <option key={kind} value={kind}>{contextKindLabel(kind)}</option>
                    ))}
                  </Select>
                  <input className={cn(FIELD_INPUT, "min-w-0 flex-1")} value={source.ref} placeholder={S.contextRefPlaceholder}
                    aria-label={S.contextRefPlaceholder}
                    onChange={(event) => updateSource(index, { ref: event.currentTarget.value })} />
                  <input className={cn(FIELD_INPUT, "w-32")} value={source.label ?? ""} placeholder={S.contextLabelPlaceholder}
                    aria-label={S.contextLabelPlaceholder}
                    onChange={(event) => updateSource(index, { label: event.currentTarget.value || undefined })} />
                  <button type="button" aria-label="Remove context" title="Remove context"
                    className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
                    onClick={() => patch({ contextSources: draft.contextSources.filter((_, at) => at !== index) })}>
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
              ))}
              <button type="button" className="ui-button self-start touch:min-h-10"
                onClick={() => patch({ contextSources: [...draft.contextSources, { kind: "note", ref: "" }] })}>
                <Plus size={16} aria-hidden="true" />
                {S.addContext}
              </button>
            </div>
          </div>
          <div>
            <span className={FIELD_LABEL}>{S.outputLabel}</span>
            <Segmented options={formatOptions} value={draft.outputFormat.kind} label={S.outputLabel} attr="system-output-format"
              onChange={(value) => patch({ outputFormat: value === "json" ? { kind: "json", schema: "{}" } : { kind: "text" } })} />
            {draft.outputFormat.kind === "json" && (
              <div className="mt-2">
                <label className={FIELD_LABEL} htmlFor="system-schema">{S.schemaLabel}</label>
                <textarea id="system-schema" className={cn(FIELD_INPUT, "min-h-[80px] font-mono resize-y")}
                  value={draft.outputFormat.schema} placeholder={S.schemaPlaceholder}
                  onChange={(event) => patch({ outputFormat: { kind: "json", schema: event.currentTarget.value } })} />
              </div>
            )}
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="system-tool">{S.toolsLabel}</label>
            <p className="mb-2 text-[12px] leading-4 text-ink-tertiary">{S.toolsHint}</p>
            <div className="flex gap-2">
              <input id="system-tool" className={cn(FIELD_INPUT, "min-w-0 flex-1")} value={toolDraft} placeholder={S.toolsPlaceholder}
                onChange={(event) => { setToolDraft(event.currentTarget.value); setToolError(""); }}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addTool(); } }} />
              <button type="button" className="ui-button touch:min-h-10" onClick={addTool}>{S.addTool}</button>
            </div>
            {toolError && <p className="mt-1 text-[12px] leading-4 text-danger">{toolError}</p>}
            {draft.allowedTools.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {draft.allowedTools.map((tool) => (
                  <span key={tool} className="ui-chip inline-flex items-center gap-1">
                    <span className="font-mono text-[12px]">{tool}</span>
                    <button type="button" aria-label={`Remove ${tool}`}
                      className="flex size-5 items-center justify-center rounded-full hover:bg-ink/[0.06]"
                      onClick={() => patch({ allowedTools: draft.allowedTools.filter((entry) => entry !== tool) })}>
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="system-model-instance">{S.modelLabel}</label>
            <div className="flex gap-2">
              <Select id="system-model-instance" aria-label={S.modelLabel}
                value={draft.model?.instanceId ?? ""}
                onChange={(event) => {
                  const instanceId = event.currentTarget.value;
                  if (!instanceId) { patch({ model: undefined }); return; }
                  const instance = instances.find((entry) => entry.instanceId === instanceId);
                  const first = instance?.models.options[0];
                  patch({ model: { instanceId, model: first?.id ?? "" } });
                }}>
                <option value="">{S.modelNone}</option>
                {instances.map((instance) => (
                  <option key={instance.instanceId} value={instance.instanceId}>
                    {instance.displayName || instance.driverKind}
                  </option>
                ))}
              </Select>
              {draft.model && modelOptions.length > 0 && (
                <Select aria-label="Model" value={draft.model.model}
                  onChange={(event) => patch({ model: { instanceId: draft.model!.instanceId, model: event.currentTarget.value } })}>
                  {modelOptions.map((option) => (
                    <option key={option.id} value={option.id}>{option.label}</option>
                  ))}
                </Select>
              )}
            </div>
          </div>
          {saveError && <p className="text-[13px] leading-[18px] text-danger">{saveError}</p>}
        </div>
        <div className="ui-modal-divider shrink-0" />
        <div className="flex shrink-0 justify-end gap-2 p-4">
          <button type="button" className="ui-button touch:min-h-10" onClick={onClose}>{S.cancel}</button>
          <button type="button" className="ui-button ui-button-primary touch:min-h-10" disabled={!canSave} onClick={save}>
            {saving ? "Saving…" : S.save}
          </button>
        </div>
      </div>
    </div>
  );
}

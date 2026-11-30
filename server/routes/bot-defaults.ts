// GET /api/bot-defaults and POST /api/bot-defaults/skills/preview: the model
// New bot offers, and the skill source a bot may preview before it is made.
import { z } from "zod";
import { otherProviderSelection } from "../checker-model.ts";
import type { AppConfig } from "../config.ts";
import type { ModelSelection } from "../contracts.ts";
import type { DefaultSelectionContext, SelectableInstance } from "../default-model-selection.ts";
import { ENGINE_LIST_REUSE_MS, type ProviderRegistry } from "../harness/registry.ts";
import { SUGGESTION_MAX_AGE_MS, suggestedSelection } from "../host/suggested-selection.ts";
import { pickBotName } from "../names.ts";
import { botSkillTemplateSchema, newBotDefaultsSchema } from "../new-bot-defaults.ts";
import { fetchSkillFromSource } from "../skill-fetch.ts";
import { parseSkillMd, scanSkillText } from "../skills.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface BotDefaultsRouteDeps {
  config(): AppConfig;
  /** A hosted model policy answers instead of the local engines. */
  hostedModels: boolean;
  registry: ProviderRegistry;
  botNames(): string[];
  notifyConfigChanged(): void;
  defaultSelection(saved?: ModelSelection | null, instances?: readonly SelectableInstance[]): Promise<ModelSelection>;
  selectableInstances<T extends SelectableInstance>(instances: readonly T[]): T[];
  selectionContext: DefaultSelectionContext;
}

export function createBotDefaultsRoutes(deps: BotDefaultsRouteDeps): RouteHandler {
  return async ({ req, res, url, path, method, json, readBody }) => {
    if (method === "GET" && path === "/api/bot-defaults") {
      const cfg = deps.config();
      const defaults = structuredClone(cfg.newBotDefaults ?? newBotDefaultsSchema.parse({})), reused = (ms: number) => deps.registry.describe({ reuse: { ms, maxAgeMs: SUGGESTION_MAX_AGE_MS, changed: () => deps.notifyConfigChanged() } }), modelSelection = await suggestedSelection({ reused: (age) => reused(age.ms), fresh: () => deps.registry.describe(), select: (instances) => deps.defaultSelection(undefined, instances) });
      const checker = url.searchParams.get("checker") === "1" && !deps.hostedModels ? otherProviderSelection(deps.selectableInstances<SelectableInstance>(await reused(ENGINE_LIST_REUSE_MS)), defaults.profile.modelSelection?.instanceId ? defaults.profile.modelSelection : modelSelection, deps.selectionContext) : undefined;
      return json(res, 200, { defaults, modelSelection, suggestedName: pickBotName(deps.botNames()), ...(checker === undefined ? {} : { checkerModelSelection: checker }) });
    }
    if (method === "POST" && path === "/api/bot-defaults/skills/preview") {
      const checked = z.object({ source: z.string().min(1).max(2000) }).strict().safeParse(await readBody(req));
      if (!checked.success) return json(res, 400, { error: checked.error.message });
      const input = checked.data;
      const fetched = await fetchSkillFromSource(input.source);
      if ("error" in fetched) return json(res, 422, { error: fetched.error });
      const skills = [];
      for (const skill of fetched.skills) {
        const text = skill.files.find(file => file.path === "SKILL.md")?.content.toString("utf8");
        if (text === undefined) continue;
        const parsed = parseSkillMd(text);
        if ("error" in parsed) return json(res, 422, { error: parsed.error });
        const extra = skill.files.length - 1, skippedWarnings = extra > 0 ? [`${extra} supporting file${extra === 1 ? "" : "s"} left out — a skill added while making a bot keeps only SKILL.md; import it from the bot's Skills afterwards for the whole folder`] : [];
        const template = botSkillTemplateSchema.safeParse({ name: parsed.name, description: parsed.description, source: skill.source, text,
          enabled: false, warnings: [...scanSkillText(text), ...skippedWarnings] });
        if (!template.success) return json(res, 422, { error: template.error.message });
        skills.push(template.data);
      }
      return json(res, 200, { skills });
    }
    return PASS;
  };
}

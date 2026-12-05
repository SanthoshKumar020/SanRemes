import type { ModelCatalog } from "./contracts.ts";
import { FREE_MODEL_PREFERENCE, isFreeModel, type OpenRouterModelRow } from "./drivers/openrouter-free.ts";

/** The runtime free-model list: the preferred free models first, then the other free models the live
 * catalog lists, in catalog order. A model counts as free the way OpenRouter names it (":free") or by
 * zero pricing; a catalog row only carries its id, so pricing is read when the row has it. */
export function listFreeModels(rows: readonly OpenRouterModelRow[]): string[] {
  const seen = new Set<string>();
  const listed: string[] = [];
  for (const row of rows) {
    if (typeof row.id !== "string" || !isFreeModel(row) || seen.has(row.id)) continue;
    seen.add(row.id);
    listed.push(row.id);
  }
  const preferred = FREE_MODEL_PREFERENCE.filter((id) => seen.has(id));
  const rest = listed.filter((id) => !FREE_MODEL_PREFERENCE.includes(id));
  return [...preferred, ...rest];
}

/** The same list from a turn catalog, whose options carry ids only. */
export function freeModelsForCatalog(catalog: ModelCatalog | undefined): string[] {
  if (!catalog) return [];
  return listFreeModels(catalog.options.map((option) => ({ id: option.id })));
}

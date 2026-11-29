import type { ResolveHook } from "node:module";

// Maps the client-only "@/lib/i18n" specifier to the auto-pick stub, so the catalog generator
// can import src/lib/ready-bots.ts under plain node, which has no tsconfig path mapping.
export const resolve: ResolveHook = async (specifier, context, nextResolve) => {
  if (specifier === "@/lib/i18n") {
    return { url: new URL("./auto-pick-i18n-stub.mts", import.meta.url).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
};

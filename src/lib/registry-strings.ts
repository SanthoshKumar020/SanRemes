// Registry strings live here, not in en.json: the locale file is being
// restructured, and these move to t() keys when it lands.
export const REGISTRY_STRINGS = {
  registryTitle: "Registry",
  registryIntro: "Every System and Skill installed here, at its version, and what it needs. Read-only: install, edit and remove things where they live.",
  systemsHeading: "Systems",
  skillsHeading: "Skills",
  version: "v",
  builtin: "Built in",
  bundled: "Bundled",
  userAdded: "Added by you",
  dependsOn: "Needs",
  problemsHeading: "Needs attention",
  healthy: "Everything lines up: every dependency resolves to an installed entry at a satisfying version.",
  loadFailed: "The registry could not be loaded.",
  retry: "Try again",
  empty: "Nothing is installed yet.",
} as const;

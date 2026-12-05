import type { LocaleKey } from "@/locales";

export type VsCodeOpenResult = {
  status: "opened" | "not-folder" | "missing" | "invalid" | "not-installed" | "launch-failed";
  detail?: string;
  resolvedFrom?: "path" | "known-location";
  foundAt?: string;
};

export type VsCodeStatus = {
  found: boolean;
  source: "path" | "known-location" | null;
  path: string | null;
};

type Translate = (key: LocaleKey, params?: Record<string, string | number>) => string;

/** The error line for an open result, or "" when VS Code opened. A folder
 * problem blames the folder, never the install. */
export function vscodeOpenError(result: VsCodeOpenResult, t: Translate): string {
  switch (result.status) {
    case "opened":
      return "";
    case "not-installed":
      return t("workspace.vscodeNotInstalled");
    case "launch-failed":
      return t("workspace.vscodeLaunchFailed", { error: result.detail ?? "unknown error" });
    default:
      return t("workspace.vscodeFolderError");
  }
}

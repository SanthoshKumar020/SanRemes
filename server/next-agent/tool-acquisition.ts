import { gate, type GateDecision } from "./permissions.ts";
export interface ToolCandidate { capability: string; tool: string; channel: "winget" | "pip" | "npm" | "play-store" | "brew" | "apt"; packageId: string; pinnedVersion?: string; }
export interface InstallProposal { candidate: ToolCandidate; command: string | null; gate: GateDecision; verify: string; }
const CATALOG: Record<string, ToolCandidate[]> = {
  ffmpeg: [
    { capability: "ffmpeg", tool: "FFmpeg", channel: "winget", packageId: "Gyan.FFmpeg" },
    { capability: "ffmpeg", tool: "FFmpeg", channel: "brew", packageId: "ffmpeg" },
    { capability: "ffmpeg", tool: "FFmpeg", channel: "apt", packageId: "ffmpeg" },
  ],
  captions: [{ capability: "captions", tool: "faster-whisper", channel: "pip", packageId: "faster-whisper" }],
  "scene-detect": [{ capability: "scene-detect", tool: "PySceneDetect", channel: "pip", packageId: "scenedetect" }],
  "video-editor-app": [{ capability: "video-editor-app", tool: "CapCut", channel: "play-store", packageId: "com.lemon.lvoverseas" }],
};
export function proposeInstall(capability: string, platform: "win32" | "darwin" | "linux" | "android", installed: string[] = []): InstallProposal | null {
  if (installed.includes(capability)) return null;
  const candidates = CATALOG[capability] ?? [];
  const channelFor = { win32: "winget", darwin: "brew", linux: "apt", android: "play-store" }[platform];
  const candidate = candidates.find((c) => c.channel === channelFor) ?? candidates.find((c) => c.channel === "pip" || c.channel === "npm") ?? candidates[0];
  if (!candidate) return null;
  const command =
    candidate.channel === "winget" ? `winget install --id ${candidate.packageId} --exact` :
    candidate.channel === "pip" ? `pip install ${candidate.packageId}${candidate.pinnedVersion ? `==${candidate.pinnedVersion}` : ""}` :
    candidate.channel === "npm" ? `npm install ${candidate.packageId}` :
    candidate.channel === "brew" ? `brew install ${candidate.packageId}` :
    candidate.channel === "apt" ? `sudo apt install ${candidate.packageId}` : null;
  // Security invariant: proposals only — this module never executes an install,
  // and Play Store installs are opened for the user to tap Install themselves.
  const decision = gate({ kind: candidate.channel === "play-store" ? "play-store-install" : "install-pinned-oss", detail: `Install ${candidate.tool} (${candidate.packageId}) via ${candidate.channel}` });
  return { candidate, command, gate: decision, verify: candidate.channel === "play-store" ? "app opens after user installs it" : `${candidate.tool} --version succeeds (smoke test)` };
}
export function capabilityGaps(needed: string[], installed: string[], platform: "win32" | "darwin" | "linux" | "android"): InstallProposal[] {
  return needed.map((n) => proposeInstall(n, platform, installed)).filter((p): p is InstallProposal => p !== null);
}

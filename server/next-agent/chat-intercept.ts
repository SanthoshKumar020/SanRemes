// Normal-chat entry to the next-agent executor layer. Only the narrow
// trigger phrases in matchNextAgentCommand are claimed; everything else
// stays ordinary bot chat. Dangerous verbs are gated here exactly as the
// executor routes gate them: payment/OTP/password/CAPTCHA are human-only,
// send/order/delete/publish/upload/install are held for the user, and an
// install is only ever a proposal, never executed.
import { instantLocalPath, redactSecrets } from "./openultron.ts";
import { gate } from "./permissions.ts";
import { createNextAgentService, type NextAgentService } from "./service.ts";

let shared: NextAgentService | undefined;
/** One in-process instance, so chat-created plans and the kill switch are the same state the routes serve. */
export function sharedNextAgentService(): NextAgentService {
  return (shared ??= createNextAgentService());
}

export type NextAgentChatService = Pick<NextAgentService, "status" | "createGoalPlan" | "editVideo" | "kill" | "resume">;

export interface NextAgentChatResult {
  intent: string;
  reply: string;
  planId?: string;
  /** Resolves to a follow-up chat line when background work (a render) settles. Never rejects. */
  pending?: Promise<string>;
}

const MACHI_VERBS = /^(edit|cut|trim|send|order|delete|pay|install)\b/i;
const EDIT_VIDEO = /^(?:(?:edit|cut|trim)\s+(?:this|the|my)\s+(?:video|reel|clip)\b|(?:edit|cut|trim)\s+(?:video|reel|clip)(?:\s*$|\s+["'~./\\]|\s+[A-Za-z]:[\\/]))/i;

/** The command inside a trigger phrase, or null when the line is ordinary chat. */
export function matchNextAgentCommand(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  let m = t.match(/^\/(?:machi|next-agent|skydive)\s+([\s\S]+)$/i);
  if (m) return m[1]!.trim();
  m = t.match(/^(?:next-agent|next agent)\s*[:,-]?\s+([\s\S]+)$/i) ?? t.match(/^skydive\s*[:-]\s*([\s\S]+)$/i);
  if (m) return m[1]!.trim();
  m = t.match(/^machi\s*[:,]?\s+([\s\S]+)$/i);
  if (m) {
    const command = m[1]!.trim();
    if (MACHI_VERBS.test(command) || /^executor\s+(stop|resume|status)\b/i.test(command)) return command;
    if (!/^(how|what|why|ena|enna|epdi|eppadi)\b/i.test(command)
      && /\b(video|reel|clip)\b/i.test(command) && /\b(edit|cut|trim)\b/i.test(command)) return command;
    return null;
  }
  if (EDIT_VIDEO.test(t)) return t;
  return null;
}

const MEDIA_PATH = /"([^"]+\.(?:mp4|mov|mkv|webm|avi))"|'([^']+\.(?:mp4|mov|mkv|webm|avi))'|((?:[A-Za-z]:[\\/]|~[\\/]|\/|\.{0,2}[\\/])[\w .()\-\\/]+\.(?:mp4|mov|mkv|webm|avi))/i;

function planReply(intent: string, created: ReturnType<NextAgentService["createGoalPlan"]>, tail: string): NextAgentChatResult {
  const steps = created.plan.steps.map((s, i) => `${i + 1}. ${s.title}`).join("\n");
  return {
    intent,
    planId: created.plan.id,
    reply: `Next-agent plan ${created.plan.id} created for: ${redactSecrets(created.plan.goal)}\n${steps}\n${tail}`,
  };
}

export async function runNextAgentChatCommand(service: NextAgentChatService, command: string): Promise<NextAgentChatResult> {
  const cmd = command.trim();
  const lower = cmd.toLowerCase();
  try {
    if (/\b(otp|password|passwd|captcha|biometric)\b/.test(lower) || /^(pay|payment)\b/.test(lower)) {
      const kind = /\botp\b/.test(lower) ? "otp" : /\b(password|passwd)\b/.test(lower) ? "password"
        : /\bcaptcha\b/.test(lower) ? "captcha" : /\bbiometric\b/.test(lower) ? "biometric" : "payment";
      const decision = gate({ kind, detail: redactSecrets(cmd) });
      return { intent: kind, reply: `Held, machi — ${decision.reason}. I did not run anything, and nothing was saved with your secret in it.` };
    }
    const held = lower.match(/^(send|order|delete|publish|upload|install|call|message)\b/);
    if (held) {
      const kind = held[1] === "send" || held[1] === "message" ? "send-message"
        : held[1] === "install" ? "install-gui-app" : held[1]!;
      const decision = gate({ kind, detail: redactSecrets(cmd) });
      const extra = held[1] === "install"
        ? " Installs are only ever proposals here — I never install anything myself; you approve and tap Install."
        : " Confirm it yourself in the app where it belongs; I will not do it from chat.";
      return { intent: kind, reply: `Held for your confirmation, machi — ${decision.reason}.${extra} Nothing was executed.` };
    }
    if (/^(executor\s+)?(status|hud)\b/.test(lower)) {
      const s = await service.status();
      return { intent: "status", reply: `Next-agent ${s.killed ? "STOPPED (kill switch on — say \"machi executor resume\" to re-enable)" : "ready"}: ${s.plans} plan(s), ${s.skills} skill(s), ffmpeg ${s.tools.ffmpeg ? "found" : "NOT found"}, ffprobe ${s.tools.ffprobe ? "found" : "NOT found"}, audit chain ${s.auditChainValid ? "valid" : "BROKEN"}.` };
    }
    if (/^(executor\s+)?(stop|kill)\b/.test(lower)) {
      service.kill("stopped from chat");
      return { intent: "stop", reply: "Next-agent executor stopped (kill switch on). Normal chat is unaffected. Say \"machi executor resume\" to re-enable it." };
    }
    if (/^(executor\s+)?resume\b/.test(lower)) {
      service.resume();
      return { intent: "resume", reply: "Next-agent executor resumed, machi." };
    }
    if (EDIT_VIDEO.test(cmd) || instantLocalPath(cmd).intent === "edit-video") {
      const created = service.createGoalPlan(redactSecrets(cmd));
      const pathMatch = cmd.match(MEDIA_PATH);
      const input = pathMatch?.[1] ?? pathMatch?.[2] ?? pathMatch?.[3];
      const sendTail = /\b(send|publish|upload)\b/.test(lower) ? " Sending/publishing the result stays your step (human gate)." : "";
      if (!input) {
        return planReply("edit-video", created,
          `No clip path in that line, so nothing rendered yet. Send the file path with the instruction, e.g. "edit this video C:\\clips\\reel.mp4 vertical captions \\"hi\\"", and I will render it here.${sendTail}`);
      }
      const status = await service.status().catch(() => null);
      const ffmpegWarn = status && !status.tools.ffmpeg
        ? " Warning: ffmpeg was not found on this machine, so the render will fail until it is installed (proposal only — I never install it myself)."
        : "";
      const pending = service.editVideo(input, cmd)
        .then((result) => `Edit done, machi: ${result.render.output}\nQA ${result.render.passed ? "passed" : `issues: ${result.render.issues.join("; ")}`} (${result.render.iterations} iteration(s)). ${result.note}${sendTail}`)
        .catch((error: unknown) => `Edit failed, machi: ${error instanceof Error ? error.message : String(error)}. The plan ${created.plan.id} is saved; the original clip was not touched.`);
      return { ...planReply("edit-video", created, `Rendering ${input} now — the result will appear in this chat when it finishes.${ffmpegWarn}${sendTail}`), pending };
    }
    const created = service.createGoalPlan(redactSecrets(cmd));
    return planReply("plan", created,
      "Execution steps stay permission-gated and the final deliver step is your review. Nothing dangerous runs from this line alone.");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/kill switch/.test(message)) {
      return { intent: "stopped", reply: "Next-agent executor is stopped (kill switch on), so I did not create a plan. Say \"machi executor resume\" to re-enable it." };
    }
    return { intent: "error", reply: `Next-agent could not run that, machi: ${redactSecrets(message)}` };
  }
}

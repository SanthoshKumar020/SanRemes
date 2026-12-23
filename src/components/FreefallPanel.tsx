import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Mic, Send, Square, Wind, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { serverFetch } from "@/lib/relay-server";
import { usePowerMode } from "@/lib/interface-mode";
import { freefallEntryVisible } from "@/lib/progressive-disclosure";

type FreefallMode = "dry-run" | "guide" | "drive" | "background";

const MODES: Array<{ mode: FreefallMode; label: string; note: string }> = [
  { mode: "dry-run", label: "Dry-run", note: "Plans only, never acts" },
  { mode: "guide", label: "Guide", note: "Points and explains, never acts" },
  { mode: "drive", label: "Drive", note: "Acts in the foreground, visibly" },
  { mode: "background", label: "Background", note: "Acts inside apps, pointer stays put" },
];

const STOP_RE = /\b(niruthu|stop)\b/i;
const TYPED_STOP_RE = /^(machi\s+)?(niruthu|stop|vendam|podhum|cancel)[.!]?$/i;
const ACTIVE_STATES = new Set(["listening", "planning", "acting", "paused-confirm", "guide"]);
// SAFETY: Electron's -webkit-app-region is not in React's CSSProperties type; the renderer accepts it as an inline style.
const NO_DRAG = { WebkitAppRegion: "no-drag" } as CSSProperties;

interface PendingConfirm { id?: string; kind?: string; summary?: string }
interface FreefallStatus {
  state?: string;
  mode?: FreefallMode;
  companion?: { plannedAction?: string; targetLabel?: string };
  pendingConfirms?: PendingConfirm[];
}
interface ActResult {
  executed?: boolean;
  reason?: string;
  command?: { type?: string; target?: string; app?: string; text?: string; url?: string };
}

interface SpeechAlternative { transcript: string }
interface SpeechResult { isFinal: boolean; 0: SpeechAlternative }
interface SpeechResultEvent { resultIndex: number; results: ArrayLike<SpeechResult> }
interface SpeechErrorEvent { error?: string }
interface SpeechRecognizer {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechRecognizerCtor = new () => SpeechRecognizer;

function speechRecognizerCtor(): SpeechRecognizerCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognizerCtor;
    webkitSpeechRecognition?: SpeechRecognizerCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await serverFetch(`/api/next-agent/freefall/${path}`, body === undefined ? undefined : {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Freefall ${path} failed (${res.status})`);
  return data;
}

function describeResult(result: ActResult): string {
  const cmd = result.command;
  const what = cmd?.text || (cmd?.target ? `${cmd.type ?? "act"} "${cmd.target}"` : cmd?.app ? `open ${cmd.app}` : cmd?.url || cmd?.type || "action");
  return `${result.executed ? "✓" : "•"} ${what}${result.reason ? ` — ${result.reason}` : ""}`;
}

export function FreefallPanel() {
  const power = usePowerMode();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<FreefallMode>("drive");
  const [sessionState, setSessionState] = useState("idle");
  const [planned, setPlanned] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [transcript, setTranscript] = useState("");
  const [typed, setTyped] = useState("");
  // Active = the continuous listening loop is armed. It survives each task and
  // each recognition restart; only Stop/deactivate or a stop word clears it.
  const [active, setActive] = useState(false);
  const [holding, setHolding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [speechSupported] = useState(() => speechRecognizerCtor() !== null);

  const recognizerRef = useRef<SpeechRecognizer | null>(null);
  const finalRef = useRef("");
  const activeRef = useRef(false);
  const holdingRef = useRef(false);
  const submittingRef = useRef(false);
  const lastPartialRef = useRef(0);
  const restartTimerRef = useRef<number | undefined>(undefined);
  const silenceTimerRef = useRef<number | undefined>(undefined);
  const speechErrorLoggedRef = useRef(false);
  // A hard speech failure (network etc.) stops the restart loop until the
  // user presses Retry — restarting every 300ms just spams the same error.
  const speechFailedRef = useRef(false);
  const seenConfirmsRef = useRef(new Set<string>());
  const offlineRef = useRef(false);
  const typedRef = useRef<HTMLInputElement>(null);

  const addLog = useCallback((line: string) => {
    setLog((prev) => [line, ...prev].slice(0, 50));
  }, []);

  const applyStatus = useCallback((status: FreefallStatus) => {
    if (status.mode) setMode(status.mode);
    if (status.state) setSessionState(status.state);
    if (status.companion?.plannedAction) setPlanned(status.companion.plannedAction);
    for (const confirm of status.pendingConfirms ?? []) {
      const key = confirm.id || `${confirm.kind}:${confirm.summary}`;
      if (seenConfirmsRef.current.has(key)) continue;
      seenConfirmsRef.current.add(key);
      addLog(`Paused before ${confirm.kind ?? "action"}: ${confirm.summary ?? "approval needed"}`);
    }
  }, [addLog]);

  const refresh = useCallback(async () => {
    try {
      applyStatus(await api<FreefallStatus>("status"));
      offlineRef.current = false;
    } catch {
      setSessionState("offline");
      if (!offlineRef.current) {
        offlineRef.current = true;
        addLog("Freefall is offline — is the SanRemes server running?");
      }
    }
  }, [addLog, applyStatus]);

  // Default to Drive so a spoken task acts in the visible foreground.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const status = await api<FreefallStatus>("mode", { mode: "drive" });
        if (!cancelled) { applyStatus(status); offlineRef.current = false; }
      } catch {
        if (!cancelled) void refresh();
      }
    })();
    return () => { cancelled = true; };
  }, [applyStatus, refresh]);

  useEffect(() => {
    if (!open && !active) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 1500);
    return () => window.clearInterval(timer);
  }, [open, active, refresh]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Unmount only: closing the panel never deactivates the listening loop.
  useEffect(() => () => {
    activeRef.current = false;
    window.clearTimeout(restartTimerRef.current);
    window.clearTimeout(silenceTimerRef.current);
    try { recognizerRef.current?.abort(); } catch { /* already stopped */ }
  }, []);

  const logResults = useCallback((results: ActResult[] | undefined) => {
    if (!results?.length) { addLog("• Nothing planned for that."); return; }
    for (const result of [...results].reverse()) addLog(describeResult(result));
  }, [addLog]);

  const stopAll = useCallback(async (why: string) => {
    activeRef.current = false;
    holdingRef.current = false;
    setActive(false);
    setHolding(false);
    window.clearTimeout(restartTimerRef.current);
    window.clearTimeout(silenceTimerRef.current);
    try { recognizerRef.current?.abort(); } catch { /* already stopped */ }
    recognizerRef.current = null;
    finalRef.current = "";
    setTranscript("");
    try {
      applyStatus(await api<FreefallStatus>("stop", {}));
      addLog(`■ Freefall off (${why}).`);
    } catch (error) {
      addLog(`Stop failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    void refresh();
  }, [addLog, applyStatus, refresh]);

  const pickMode = async (next: FreefallMode) => {
    setMode(next);
    try {
      applyStatus(await api<FreefallStatus>("mode", { mode: next }));
      addLog(`Mode: ${MODES.find((m) => m.mode === next)?.label ?? next}`);
    } catch (error) {
      addLog(`Mode change failed: ${error instanceof Error ? error.message : String(error)}`);
      void refresh();
    }
  };

  // One recognition cycle. A fresh recognizer per command keeps final-result
  // accumulation from leaking across commands; onend re-arms while active.
  const startRecognizer = useCallback(() => {
    if (!activeRef.current || submittingRef.current) return;
    const Ctor = speechRecognizerCtor();
    if (!Ctor) return;
    try { recognizerRef.current?.abort(); } catch { /* already stopped */ }
    const recognizer = new Ctor();
    recognizer.lang = "en-IN";
    recognizer.interimResults = true;
    recognizer.continuous = true;
    recognizer.onresult = (event) => {
      if (!activeRef.current || recognizerRef.current !== recognizer) return;
      if (speechFailedRef.current) { speechFailedRef.current = false; setSpeechError(null); }
      let interim = "";
      let gotFinal = false;
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal) { finalRef.current += result[0].transcript; gotFinal = true; }
        else interim += result[0].transcript;
      }
      const text = `${finalRef.current} ${interim}`.trim();
      setTranscript(text);
      if (text) setPlanned(text);
      if (STOP_RE.test(text)) { void stopAll("niruthu/stop heard"); return; }
      const now = Date.now();
      if (text && now - lastPartialRef.current > 400) {
        lastPartialRef.current = now;
        void api("talk", { phase: "partial", transcript: text }).catch(() => {});
      }
      // Hands-free cycles submit on a short silence after a final result;
      // the first, held utterance submits on release instead.
      if (!holdingRef.current && interim.trim()) window.clearTimeout(silenceTimerRef.current);
      if (!holdingRef.current && gotFinal && finalRef.current.trim()) {
        window.clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = window.setTimeout(() => {
          if (activeRef.current && !holdingRef.current) void submitTranscriptRef.current(finalRef.current.trim());
        }, 900);
      }
    };
    recognizer.onerror = (event) => {
      if (!activeRef.current || recognizerRef.current !== recognizer) return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setSpeechError("Microphone blocked — allow mic access, retry speech, or type the task below.");
        addLog("Microphone blocked — allow mic access, or type the task below.");
        void stopAll("microphone blocked");
        return;
      }
      if (event.error === "no-speech" || event.error === "aborted") return;
      // Network and other hard failures: surface typed input + retry, and
      // stop the auto-restart loop instead of spamming the same error.
      speechFailedRef.current = true;
      const message = event.error === "network"
        ? "Speech recognition network error — voice is unavailable right now. Type the task below, or retry speech."
        : `Speech error: ${event.error ?? "unknown"} — type the task below, or retry speech.`;
      setSpeechError(message);
      if (!speechErrorLoggedRef.current) {
        speechErrorLoggedRef.current = true;
        addLog(message);
      }
      window.setTimeout(() => typedRef.current?.focus(), 50);
    };
    recognizer.onend = () => {
      if (!activeRef.current || recognizerRef.current !== recognizer || submittingRef.current) return;
      if (speechFailedRef.current) return;
      // A pending final is about to submit and re-arm itself; anything else
      // (silence timeout, browser ending the session) restarts in place.
      if (!holdingRef.current && finalRef.current.trim()) return;
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = window.setTimeout(() => startRecognizer(), 300);
    };
    recognizerRef.current = recognizer;
    try {
      recognizer.start();
    } catch {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = window.setTimeout(() => startRecognizer(), 600);
    }
  }, [addLog, stopAll]);

  // Submit one command, then re-arm listening for the next while still active.
  const submitTranscript = useCallback(async (text: string) => {
    if (submittingRef.current) return;
    window.clearTimeout(silenceTimerRef.current);
    if (!text) {
      if (activeRef.current) startRecognizer();
      return;
    }
    if (STOP_RE.test(text)) { await stopAll("niruthu/stop heard"); return; }
    submittingRef.current = true;
    setBusy(true);
    try { recognizerRef.current?.stop(); } catch { /* already stopped */ }
    recognizerRef.current = null;
    finalRef.current = "";
    setTranscript("");
    addLog(`🎙 “${text}”`);
    try {
      const data = await api<{ results?: ActResult[]; status?: FreefallStatus }>("talk", { phase: "release", transcript: text });
      logResults(data.results);
      if (data.status) applyStatus(data.status);
    } catch (error) {
      addLog(`Task failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      submittingRef.current = false;
      setBusy(false);
      void refresh();
      if (activeRef.current) {
        addLog("🎙 Listening for the next command — say “niruthu” or press Stop to turn off.");
        try { applyStatus(await api<FreefallStatus>("talk", { phase: "press" })); } catch { /* status poll reports offline */ }
        if (activeRef.current) startRecognizer();
      }
    }
  }, [addLog, applyStatus, logResults, refresh, startRecognizer, stopAll]);
  const submitTranscriptRef = useRef(submitTranscript);
  submitTranscriptRef.current = submitTranscript;

  const pressTalk = async () => {
    // Pressing again while the loop is armed (and not mid-hold) deactivates.
    if (activeRef.current && !holdingRef.current) { await stopAll("deactivate pressed"); return; }
    if (holdingRef.current) return;
    if (!speechRecognizerCtor()) {
      addLog("No speech recognition here — type the task below instead.");
      typedRef.current?.focus();
      return;
    }
    setOpen(true);
    activeRef.current = true;
    holdingRef.current = true;
    speechErrorLoggedRef.current = false;
    speechFailedRef.current = false;
    setSpeechError(null);
    setActive(true);
    setHolding(true);
    finalRef.current = "";
    setTranscript("");
    try {
      applyStatus(await api<FreefallStatus>("talk", { phase: "press" }));
    } catch (error) {
      activeRef.current = false;
      holdingRef.current = false;
      setActive(false);
      setHolding(false);
      addLog(`Talk failed: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    if (activeRef.current) startRecognizer();
  };

  const releaseTalk = async () => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    setHolding(false);
    if (!activeRef.current) return;
    const text = finalRef.current.trim() || transcript.trim();
    if (text) {
      await submitTranscript(text);
    } else {
      // Released with nothing heard: stay active and keep listening hands-free.
      addLog("🎙 Listening — speak a command, or say “niruthu” to turn off.");
      startRecognizer();
    }
  };

  const retrySpeech = async () => {
    speechFailedRef.current = false;
    speechErrorLoggedRef.current = false;
    setSpeechError(null);
    if (!speechRecognizerCtor()) {
      setSpeechError("No speech recognition here — type the task below instead.");
      typedRef.current?.focus();
      return;
    }
    setOpen(true);
    if (!activeRef.current) {
      activeRef.current = true;
      setActive(true);
      try {
        applyStatus(await api<FreefallStatus>("talk", { phase: "press" }));
      } catch (error) {
        activeRef.current = false;
        setActive(false);
        addLog(`Talk failed: ${error instanceof Error ? error.message : String(error)}`);
        return;
      }
    }
    addLog("🎙 Retrying speech — speak a command, or say “niruthu” to turn off.");
    if (activeRef.current) startRecognizer();
  };

  const sendTyped = async () => {
    const goal = typed.trim();
    if (!goal || busy) return;
    if (TYPED_STOP_RE.test(goal)) { setTyped(""); await stopAll("typed niruthu/stop"); return; }
    setTyped("");
    setBusy(true);
    addLog(`⌨ “${goal}”`);
    try {
      const data = await api<{ results?: ActResult[]; status?: FreefallStatus }>("task", { goal });
      logResults(data.results);
      if (data.status) applyStatus(data.status);
    } catch (error) {
      addLog(`Task failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  const sessionActive = active || busy || ACTIVE_STATES.has(sessionState);
  const modeLabel = MODES.find((m) => m.mode === mode)?.label ?? mode;
  if (!freefallEntryVisible(power, open || sessionActive)) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-2" style={NO_DRAG}>
      {open && (
        <section
          aria-label="Freefall"
          className="flex max-h-[min(560px,calc(100dvh-96px))] w-[min(340px,calc(100vw-32px))] flex-col gap-3 overflow-y-auto rounded-2xl border border-hairline bg-card p-3 text-ink shadow-xl"
        >
          <header className="flex items-center gap-2">
            <Wind size={16} aria-hidden="true" className="text-accent" />
            <h2 className="text-[14px] font-semibold">Freefall</h2>
            <span className="rounded-full bg-accent/12 px-2 py-0.5 text-[11px] font-medium text-accent">{modeLabel}</span>
            <span className="text-[12px] text-ink-secondary" aria-live="polite">
              {busy ? "working" : active ? "listening" : sessionState}
            </span>
            <button
              type="button"
              aria-label="Close Freefall panel (listening stays on)"
              title="Close panel — listening stays on until Stop"
              onClick={() => setOpen(false)}
              className="ms-auto rounded-md p-1 text-ink-secondary hover:bg-raised hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </header>

          <div role="group" aria-label="Freefall mode" className="grid grid-cols-4 gap-1">
            {MODES.map(({ mode: value, label, note }) => (
              <button
                key={value}
                type="button"
                title={note}
                aria-pressed={mode === value}
                onClick={() => void pickMode(value)}
                className={cn(
                  "rounded-lg border px-1 py-1.5 text-[12px] font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus",
                  mode === value
                    ? "border-accent bg-accent text-accent-ink"
                    : "border-hairline bg-raised text-ink-secondary hover:bg-raised-hover hover:text-ink",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="-mt-1 text-[12px] text-ink-secondary">{MODES.find((m) => m.mode === mode)?.note}</p>

          <div className="min-h-10 rounded-xl bg-inset px-3 py-2 text-[13px]" aria-live="polite">
            {active && transcript
              ? transcript
              : planned || "Hold the mic and speak. Freefall then keeps listening for the next command — say “niruthu” or “stop” to turn it off."}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              aria-pressed={active}
              aria-label={active && !holding ? "Deactivate Freefall listening" : "Hold to talk"}
              onPointerDown={(event) => { event.preventDefault(); void pressTalk(); }}
              onPointerUp={() => void releaseTalk()}
              onPointerLeave={() => void releaseTalk()}
              onPointerCancel={() => void releaseTalk()}
              onKeyDown={(event) => {
                if ((event.key === " " || event.key === "Enter") && !event.repeat) { event.preventDefault(); void pressTalk(); }
              }}
              onKeyUp={(event) => {
                if (event.key === " " || event.key === "Enter") { event.preventDefault(); void releaseTalk(); }
              }}
              onContextMenu={(event) => event.preventDefault()}
              className={cn(
                "flex flex-1 touch-none select-none items-center justify-center gap-2 rounded-xl px-3 py-3 text-[14px] font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus",
                active ? "bg-danger text-danger-ink" : "bg-accent text-accent-ink hover:brightness-110",
              )}
            >
              <Mic size={16} aria-hidden="true" />
              {holding
                ? "Listening… release to run"
                : active
                  ? busy ? "Working… then listening" : "Listening… tap to turn off"
                  : "Hold to talk"}
            </button>
            <button
              type="button"
              onClick={() => void stopAll("Stop pressed")}
              className="flex items-center gap-1.5 rounded-xl border border-hairline bg-raised px-3 py-3 text-[14px] font-medium text-ink hover:bg-raised-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
            >
              <Square size={14} aria-hidden="true" />
              Stop
            </button>
          </div>

          {speechError && (
            <div role="alert" className="flex flex-col gap-2 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5 text-[13px] text-ink">
              <p>{speechError}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void retrySpeech()}
                  className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[13px] font-medium text-accent-ink hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <Mic size={14} aria-hidden="true" />
                  Retry speech
                </button>
                <button
                  type="button"
                  onClick={() => typedRef.current?.focus()}
                  className="rounded-lg border border-hairline bg-raised px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-raised-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                >
                  Type instead
                </button>
              </div>
            </div>
          )}

          <form
            className="flex gap-2"
            onSubmit={(event) => { event.preventDefault(); void sendTyped(); }}
          >
            <input
              ref={typedRef}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder={speechError
                ? "Type your task here — speech is unavailable…"
                : speechSupported ? "Or type a task…" : "Type a task…"}
              aria-label="Type a Freefall task"
              className={cn(
                "min-w-0 flex-1 rounded-xl bg-inset px-3 text-ink placeholder:text-ink-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus",
                speechError
                  ? "border-2 border-accent py-3 text-[14px]"
                  : "border border-hairline py-2.5 text-[13px]",
              )}
            />
            <button
              type="submit"
              disabled={busy || !typed.trim()}
              aria-label="Send task"
              className={cn(
                "flex items-center gap-1.5 rounded-xl px-3 font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-40",
                speechError
                  ? "bg-accent py-3 text-[14px] text-accent-ink hover:brightness-110"
                  : "bg-raised py-2.5 text-[13px] text-ink hover:bg-raised-hover",
              )}
            >
              <Send size={14} aria-hidden="true" />
              Send
            </button>
          </form>
          <p className="-mt-1 text-[12px] text-ink-secondary">
            Try: “YouTube open panni play pannu”
          </p>

          <div aria-live="polite" aria-label="Freefall status and planned actions" className="flex max-h-40 flex-col gap-1 overflow-y-auto text-[12px] text-ink-secondary">
            {log.length === 0
              ? <p>No actions yet. Planned actions and results show here before and after they run.</p>
              : log.map((line, index) => <p key={`${index}-${line}`} className="whitespace-pre-wrap break-words">{line}</p>)}
          </div>
        </section>
      )}

      <button
        type="button"
        aria-expanded={open}
        aria-pressed={open || sessionActive}
        aria-label={active ? "Freefall, listening" : sessionActive ? `Freefall, ${sessionState}` : "Freefall"}
        title={`Freefall — ${modeLabel}${active ? ", listening (Stop turns it off)" : sessionActive ? `, ${sessionState}` : ""}`}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "flex items-center gap-2 rounded-full border px-4 py-2.5 text-[14px] font-medium shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus",
          open || sessionActive
            ? "border-accent bg-accent text-accent-ink"
            : "border-hairline bg-card text-ink hover:bg-raised",
        )}
      >
        <span
          aria-hidden="true"
          className={cn("size-2 rounded-full", sessionActive ? "animate-pulse bg-danger" : mode === "drive" || mode === "background" ? "bg-success" : "bg-ink-tertiary")}
        />
        <Wind size={16} aria-hidden="true" />
        Freefall
        {active
          ? <span className="text-[11px] opacity-90">listening</span>
          : mode !== "drive" && <span className="text-[11px] opacity-80">{modeLabel}</span>}
      </button>
    </div>
  );
}

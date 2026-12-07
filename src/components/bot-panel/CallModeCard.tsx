import { AudioLines } from "lucide-react";

import { CALL_MODES, callModeHint, effectiveCallMode, setCallMode, useCallMode, type CallMode } from "@/lib/call-mode";
import { callCapabilityHelp } from "@/lib/call-capability";
import { listensHere, missingListenKey, speechBridge } from "@/lib/speech";
import { t } from "@/lib/i18n";
import { useDesktopCapabilities } from "../DesktopCapabilities";
import { Card, ColRow, RowIcon, RowText, Segmented, type SegmentOption } from "./rows";
import { sameFields, useStoreSelector } from "@/state/store-select";

/** Take turns or Live: how a call with this bot runs on this device. */
export function CallModeCard() {
  const state = useStoreSelector((s) => ({ config: s.config }), sameFields);
  const { capabilities, ready } = useDesktopCapabilities();
  const storedCallMode = useCallMode();

  // As the call button: where this device cannot listen in turns, a call is always Live.
  const turnsHere = !ready || listensHere(capabilities, state.config);
  const callMode = effectiveCallMode(storedCallMode, { turnsHere, canLive: true });
  const turnsHelp = turnsHere ? null : callCapabilityHelp(capabilities, Boolean(speechBridge(state.config)?.speechStart), missingListenKey(capabilities, state.config));
  const callOptions: SegmentOption<CallMode>[] = CALL_MODES.map((entry) => ({
    value: entry.id,
    label: t(entry.label),
    disabled: entry.id === "turns" && turnsHelp !== null,
    tooltip: entry.id === "turns" && turnsHelp ? `${turnsHelp.label}. ${turnsHelp.reason}` : entry.id === "live" ? t("call.mode.liveHint") : callModeHint("turns", { config: state.config }),
  }));

  return (
    <Card anchor="call">
      <ColRow data-panel-row="call-mode">
        <div className="flex items-center gap-2.5">
          <RowIcon icon={AudioLines} />
          <RowText title={t("call.mode.menu")} />
        </div>
        <div className="pl-[38px]">
          <Segmented attr="data-call-mode" label={t("call.mode.menu")} value={callMode} onChange={setCallMode} options={callOptions} />
        </div>
      </ColRow>
    </Card>
  );
}

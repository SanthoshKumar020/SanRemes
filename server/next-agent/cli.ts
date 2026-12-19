// CLI for the next-agent core, same service the /api/next-agent routes use.
//   pnpm next-agent status
//   pnpm next-agent plan "edit this video into a 30s reel"
//   pnpm next-agent proposals ffmpeg captions
//   pnpm next-agent render timeline.json [output.mp4] [planId]
//   pnpm next-agent skills <query> | audit | kill | resume
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createNextAgentService, type Platform } from "./service.ts";
import type { Timeline } from "./video-pipeline.ts";
import { BrowserDomExecutor, type BrowserAction } from "./browser-executor.ts";
import { generateDemoSources } from "./edit-video.ts";
import { RemoteExecutor, remoteConfigFromEnv } from "./remote-executor.ts";
import { ConfirmGate, Overlay, ScreenStream } from "./skydive.ts";
import { renderOverlayOnFrame } from "./overlay-render.ts";

const [command, ...args] = process.argv.slice(2);
const service = createNextAgentService();
const platform: Platform = process.platform === "win32" || process.platform === "darwin" ? process.platform : "linux";
const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));

switch (command) {
  case "status": print(await service.status()); break;
  case "plan": {
    const goal = args.join(" ").trim();
    if (!goal) { console.error('usage: pnpm next-agent plan "edit this video into a reel"'); process.exit(2); }
    print(service.createGoalPlan(goal));
    break;
  }
  case "proposals": print({ proposals: service.proposals(args, [], platform), note: "Proposals only — nothing is installed by the agent." }); break;
  case "render": {
    const [timelineFile, output, planId] = args;
    if (!timelineFile) { console.error("usage: pnpm next-agent render timeline.json [output.mp4] [planId]"); process.exit(2); }
    const timeline = JSON.parse(readFileSync(timelineFile, "utf8")) as Timeline;
    print(await service.render(planId ?? null, timeline, output));
    break;
  }
  case "browser": {
    // pnpm next-agent browser https://example.com '[{"type":"click","role":"link","name":"More"}]'
    const [url, actionsJson, overlayOut] = args;
    if (!url) { console.error('usage: pnpm next-agent browser <https-url> [actions-json] [overlay-png]'); process.exit(2); }
    const stream = new ScreenStream("browser-screencast");
    const exec = new BrowserDomExecutor({ confirms: new ConfirmGate(), assertAlive: () => service.assertAlive(), stream });
    const results = [await exec.act({ type: "navigate", url })];
    for (const action of (actionsJson ? JSON.parse(actionsJson) as BrowserAction[] : [])) {
      results.push(await exec.act(action));
    }
    let overlay: unknown;
    if (overlayOut && exec.lastFramePng && exec.lastSnapshot) {
      const o = new Overlay();
      const target = exec.lastSnapshot.elements.find((e) => e.visible && e.name && e.y >= 0 && e.y < 760);
      if (target) o.highlightTarget({ x: target.x, y: target.y, w: target.w, h: target.h }, target.name, Date.now());
      o.show({ kind: "label", x: 24, y: 748, text: "SanRemes browser executor" }, Date.now(), 60_000);
      overlay = await renderOverlayOnFrame(exec.lastFramePng, o, 1280, 800, overlayOut);
    }
    await exec.close();
    print({ results: results.map((r) => ({ ...r, snapshot: r.snapshot && { ...r.snapshot, aria: r.snapshot.aria.slice(0, 2000) } })),
      stream: stream.stats(), overlay });
    break;
  }
  case "edit-video": {
    // pnpm next-agent edit-video <clip> "<instruction>" [output.mp4] [music-file]
    const [input, instruction, output, musicFile] = args;
    if (!input || !instruction) { console.error('usage: pnpm next-agent edit-video <clip> "<instruction>" [output.mp4] [music]'); process.exit(2); }
    print(await service.editVideo(input, instruction, output, { musicFile }));
    break;
  }
  case "demo-edit": {
    // Synthetic proof render: test pattern + tones -> karaoke/duck/crossfade MP4.
    const output = args[0] ?? join(process.cwd(), "sanremes-demo-edit.mp4");
    const sources = await generateDemoSources(join(dirname(output), "demo-sources"));
    print(await service.editVideo(sources.clip,
      'vertical 720p crossfade ducking karaoke caption "SanRemes edit panniduchu machi" vivid',
      output, { musicFile: sources.music, name: "SanRemes demo edit" }));
    break;
  }
  case "remote-health": {
    const remote = new RemoteExecutor(remoteConfigFromEnv(), { confirms: new ConfirmGate(), assertAlive: () => service.assertAlive() });
    print({
      windows: await remote.health("windows-uia"),
      android: await remote.health("android-accessibility"),
    });
    break;
  }
  case "skills": print({ skills: service.searchSkills(args.join(" ")) }); break;
  case "audit": print({ entries: service.audit() }); break;
  case "kill": service.kill(args.join(" ") || "stopped from CLI"); print({ killed: true }); break;
  case "resume": service.resume(); print({ killed: false }); break;
  default:
    console.error('commands: status | plan <goal> | proposals <capability...> | render <timeline.json> [output.mp4] [planId] | browser <url> [actions-json] [overlay-png] | edit-video <clip> "<instruction>" [output.mp4] [music] | demo-edit [output.mp4] | remote-health | skills <query> | audit | kill | resume');
    process.exit(2);
}

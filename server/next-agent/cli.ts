// CLI for the next-agent core, same service the /api/next-agent routes use.
//   pnpm next-agent status
//   pnpm next-agent plan "edit this video into a 30s reel"
//   pnpm next-agent proposals ffmpeg captions
//   pnpm next-agent render timeline.json [output.mp4] [planId]
//   pnpm next-agent skills <query> | audit | kill | resume
import { readFileSync } from "node:fs";
import { createNextAgentService, type Platform } from "./service.ts";
import type { Timeline } from "./video-pipeline.ts";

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
  case "skills": print({ skills: service.searchSkills(args.join(" ")) }); break;
  case "audit": print({ entries: service.audit() }); break;
  case "kill": service.kill(args.join(" ") || "stopped from CLI"); print({ killed: true }); break;
  case "resume": service.resume(); print({ killed: false }); break;
  default:
    console.error("commands: status | plan <goal> | proposals <capability...> | render <timeline.json> [output.mp4] [planId] | skills <query> | audit | kill | resume");
    process.exit(2);
}

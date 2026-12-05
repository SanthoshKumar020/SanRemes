#!/usr/bin/env node
// GEPA skill evolution, on demand: evolve the evaluator prompt against a
// deterministic rubric, record every round in SIM, and propose the winner.
// Nothing is ever applied without an explicit --apply.
import { dispatchGepaCli, parseGepaArgs } from "../server/skill-evolution/cli.ts";

try {
  const report = await dispatchGepaCli(parseGepaArgs(process.argv.slice(2)));
  console.log(report);
} catch (error) {
  console.error(`gepa-evolve: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

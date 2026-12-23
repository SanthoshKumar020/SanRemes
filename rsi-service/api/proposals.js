import { randomUUID } from "node:crypto";

import { isAdmin, rateLimited, readJsonBody, state, validateBundle } from "./_lib.js";

// GET list + approve/reject are admin-only. POST submits a proposal for
// review; nothing submitted here applies anywhere without admin approval
// and a new signed config bundle.
export default async function handler(req, res) {
  if (rateLimited(req)) return res.status(429).json({ error: "rate limited" });
  const action = req.query?.action;
  const id = req.query?.id;

  if (req.method === "GET") {
    if (!isAdmin(req)) return res.status(403).json({ error: "admin token required" });
    const byName = {};
    for (const e of state.events) byName[e.name] = (byName[e.name] ?? 0) + 1;
    return res.status(200).json({ proposals: state.proposals, metrics: { total: state.events.length, byName } });
  }

  if (req.method === "POST" && (action === "approve" || action === "reject")) {
    if (!isAdmin(req)) return res.status(403).json({ error: "admin token required" });
    const proposal = state.proposals.find((p) => p.id === id);
    if (!proposal) return res.status(404).json({ error: "proposal not found" });
    if (proposal.status !== "pending") return res.status(409).json({ error: `already ${proposal.status}` });
    proposal.status = action === "approve" ? "approved" : "rejected";
    proposal.decidedAt = Date.now();
    return res.status(200).json({ proposal });
  }

  if (req.method === "POST") {
    const body = await readJsonBody(req);
    if (!body || typeof body !== "object") return res.status(400).json({ error: "send a JSON object" });
    if (!["playbook", "config", "ui"].includes(body.kind)) return res.status(400).json({ error: "kind invalid" });
    if (body.kind === "config") {
      const error = validateBundle(body.bundle);
      if (error) return res.status(400).json({ error });
    }
    const text = JSON.stringify(body);
    if (text.length > 65_536) return res.status(400).json({ error: "proposal too large" });
    const proposal = {
      id: randomUUID(),
      kind: body.kind,
      status: "pending",
      createdAt: Date.now(),
      source: typeof body.source === "string" ? body.source.slice(0, 64) : "client",
      ...(body.bullet ? { bullet: body.bullet } : {}),
      ...(body.bundle ? { bundle: body.bundle } : {}),
      ...(body.ui ? { ui: body.ui } : {}),
      ...(typeof body.rationale === "string" ? { rationale: body.rationale.slice(0, 500) } : {}),
    };
    state.proposals.push(proposal);
    if (state.proposals.length > 500) state.proposals.splice(0, state.proposals.length - 500);
    return res.status(200).json({ proposal });
  }

  return res.status(405).json({ error: "method not allowed" });
}

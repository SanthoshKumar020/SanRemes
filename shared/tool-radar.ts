export interface RadarTool {
  name: string;
  url: string;
  license: string;
  stars: number;
  lastCommitDays: number;
  fit: 'company' | 'product' | 'marketing' | 'client';
  cost: 'free' | 'freemium' | 'paid';
}

export function scoreTool(t: RadarTool): { score: number; verdict: string } {
  let s = 0;
  if (/mit|apache|bsd/i.test(t.license)) s += 30;
  else if (/agpl|gpl/i.test(t.license)) s += 5; // copyleft: internal only
  if (t.stars >= 10000) s += 25; else if (t.stars >= 1000) s += 15; else if (t.stars >= 100) s += 5;
  if (t.lastCommitDays <= 30) s += 25; else if (t.lastCommitDays <= 180) s += 10;
  if (t.cost === 'free') s += 20; else if (t.cost === 'freemium') s += 8;
  const verdict = s >= 70 ? 'adopt-candidate' : s >= 45 ? 'watch' : 'skip';
  return { score: s, verdict };
}

export const SKILL_PACKS = [
  { id: 'sales', name: 'Sales Skill Pack', jobs: ['lead scoring', 'follow-up drafts', 'proposal builder', 'pipeline report'] },
  { id: 'fundraising', name: 'Fundraising Skill Pack', jobs: ['deck outline', 'investor list', 'metrics one-pager', 'Q&A prep'] },
  { id: 'web', name: 'Prompt-to-Website Pack', jobs: ['brief to sections', 'copy draft', 'SEO checklist', 'launch QA'] },
  { id: 'local-ai', name: 'Local AI Pack', jobs: ['model picker by RAM', 'offline setup', 'cost comparison', 'privacy check'] },
  { id: 'support', name: 'Support Skill Pack', jobs: ['FAQ answers', 'draft replies', 'escalation rules', 'CSAT report'] },
] as const;

export interface Scenario { name: string; costInr: number; hoursSavedPerMonth: number; risk: 'low' | 'med' | 'high' }
export function simulateDecision(scenarios: Scenario[], hourlyValueInr = 500) {
  return scenarios.map(s => {
    const monthlyValue = s.hoursSavedPerMonth * hourlyValueInr;
    const paybackMonths = monthlyValue > 0 ? +(s.costInr / monthlyValue).toFixed(1) : Infinity;
    const riskPenalty = s.risk === 'high' ? 0.5 : s.risk === 'med' ? 0.8 : 1;
    return { ...s, monthlyValue, paybackMonths, adjustedValue: Math.round(monthlyValue * riskPenalty) };
  }).sort((a, b) => b.adjustedValue - a.adjustedValue);
}

export function tokenSaverTip(fileType: string): string {
  if (/pdf/i.test(fileType)) return 'Convert PDF to clean Markdown/text before sending to an LLM — usually far fewer tokens, same facts.';
  if (/docx|xlsx|pptx/i.test(fileType)) return 'Extract text/tables first; do not upload raw office files when text is enough.';
  return 'Send only the needed section, not the whole file.';
}

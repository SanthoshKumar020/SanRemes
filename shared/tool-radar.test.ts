import { describe, expect, it } from 'vitest';
import { scoreTool, simulateDecision, tokenSaverTip, SKILL_PACKS } from './tool-radar';
describe('tool radar', () => {
  it('scores permissive free active tools high', () => {
    expect(scoreTool({name:'x',url:'',license:'MIT',stars:20000,lastCommitDays:3,fit:'product',cost:'free'}).verdict).toBe('adopt-candidate');
  });
  it('penalizes copyleft stale paid', () => {
    expect(scoreTool({name:'x',url:'',license:'AGPL-3.0',stars:10,lastCommitDays:900,fit:'product',cost:'paid'}).verdict).toBe('skip');
  });
  it('simulates payback', () => {
    const [best] = simulateDecision([{name:'a',costInr:10000,hoursSavedPerMonth:40,risk:'low'}]);
    expect(best.paybackMonths).toBe(0.5);
  });
  it('has skill packs and token tips', () => {
    expect(SKILL_PACKS.length).toBeGreaterThanOrEqual(5);
    expect(tokenSaverTip('report.pdf')).toContain('Markdown');
  });
});

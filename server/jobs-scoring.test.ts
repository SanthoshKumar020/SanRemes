import { describe, expect, it } from "vitest";

import { MIN_APPLY_SCORE, scoreRole } from "./jobs-scoring.ts";

const CV = {
  skills: ["Python", "SQL", "Airflow", "Spark"],
  title: "Data Engineer",
  location: "Hyderabad",
};

function job(overrides: { title?: string; location?: string; jdKeywords?: string[]; jdText?: string } = {}) {
  return {
    title: overrides.title ?? "Data Engineer",
    location: overrides.location,
    jdKeywords: overrides.jdKeywords ?? [],
    jdText: overrides.jdText,
  };
}

describe("scoreRole", () => {
  it("scores 5 when every listed skill is on the CV", () => {
    const result = scoreRole(CV, job({ jdKeywords: ["Python", "SQL", "Airflow", "Spark"] }));
    expect(result.score).toBe(5);
    expect(result.matched).toEqual(["Python", "SQL", "Airflow", "Spark"]);
    expect(result.missing).toEqual([]);
    expect(result.reasons[0]).toBe("Matches 4 of 4 listed skills.");
  });

  it("scores 4 for a three-in-four match and names what is missing", () => {
    const result = scoreRole(CV, job({ jdKeywords: ["Python", "SQL", "Spark", "Kafka"] }));
    expect(result.score).toBe(4);
    expect(result.matched).toEqual(["Python", "SQL", "Spark"]);
    expect(result.missing).toEqual(["Kafka"]);
    expect(result.reasons).toContain("Missing: Kafka.");
  });

  it("scores 3 at the apply threshold for a two-in-five match", () => {
    const result = scoreRole(CV, job({ jdKeywords: ["Python", "SQL", "Kafka", "dbt", "Go"] }));
    expect(result.score).toBe(3);
    expect(result.score).toBeGreaterThanOrEqual(MIN_APPLY_SCORE);
  });

  it("scores 2 for a one-in-five match and 1 when nothing matches", () => {
    expect(scoreRole(CV, job({ jdKeywords: ["Python", "Kafka", "dbt", "Go", "Rust"] })).score).toBe(2);
    const none = scoreRole(CV, job({ jdKeywords: ["Kafka", "dbt", "Go", "Rust"] }));
    expect(none.score).toBe(1);
    expect(none.missing).toEqual(["Kafka", "dbt", "Go", "Rust"]);
  });

  it("drops one step when the title names a different kind of work", () => {
    const result = scoreRole(CV, job({ title: "Backend Developer", jdKeywords: ["Python", "SQL", "Airflow", "Spark"] }));
    expect(result.score).toBe(4);
    expect(result.reasons).toContain("The title does not mention your current title.");
  });

  it("stays neutral at 3 when the posting lists no skills to match", () => {
    const result = scoreRole(CV, job({}));
    expect(result.score).toBe(3);
    expect(result.reasons[0]).toBe("The posting lists no skills to match.");
  });

  it("falls back to the job text when no keyword list is given", () => {
    const result = scoreRole(CV, job({ jdText: "We need Python and SQL for our pipelines." }));
    expect(result.score).toBe(5);
    expect(result.matched).toEqual(["Python", "SQL"]);
  });

  it("never invents a skill: every matched skill is on the CV", () => {
    const result = scoreRole(CV, job({ jdKeywords: ["Python", "Kafka", "SQL"] }));
    expect(result.matched.every((skill) => CV.skills.includes(skill))).toBe(true);
    expect(result.missing).toEqual(["Kafka"]);
  });

  it("notes a location mismatch as a reason without dropping the score", () => {
    const result = scoreRole(CV, job({ location: "Pune", jdKeywords: ["Python", "SQL", "Airflow", "Spark"] }));
    expect(result.score).toBe(5);
    expect(result.reasons).toContain("The location does not match your location.");
  });
});

import { describe, expect, test } from "vitest";
import { scoreProperty } from "./score-property";
import { EvidenceFinding, Requirement } from "./types";

const sampleUrl = "https://example.com";

describe("scoreProperty — Task 001 Acceptance Tests", () => {
  test("1. All criteria met -> match score 100 and coverage 100", () => {
    const requirements: Requirement[] = [
      { key: "cost", requirement: "Rent <= $4500", weight: 10, hardConstraint: true, expectedValue: { max: 4500 } },
      { key: "laundry", requirement: "In-unit laundry", weight: 7, hardConstraint: true, expectedValue: true },
    ];
    const findings: EvidenceFinding[] = [
      { criterionKey: "cost", value: 4200, specificity: "exact_unit", confidence: "high", sourceUrl: sampleUrl },
      { criterionKey: "laundry", value: true, specificity: "exact_unit", confidence: "high", sourceUrl: sampleUrl },
    ];

    const report = scoreProperty(requirements, findings);
    expect(report.matchScore).toBe(100);
    expect(report.evidenceCoverage).toBe(100);
    expect(report.decisionStatus).toBe("eligible");
  });

  test("2. Half the weighted criteria met, half not met -> match score 50", () => {
    const requirements: Requirement[] = [
      { key: "cost", requirement: "Rent <= $4500", weight: 10, hardConstraint: false, expectedValue: { max: 4500 } },
      { key: "parking", requirement: "Included parking", weight: 10, hardConstraint: false, expectedValue: true },
    ];
    const findings: EvidenceFinding[] = [
      { criterionKey: "cost", value: 4100, specificity: "exact_unit", confidence: "high", sourceUrl: sampleUrl },
      { criterionKey: "parking", value: false, specificity: "property_wide", confidence: "high", sourceUrl: sampleUrl },
    ];

    const report = scoreProperty(requirements, findings);
    expect(report.matchScore).toBe(50);
    expect(report.evidenceCoverage).toBe(100);
  });

  test("3. Unknown criteria -> reduce match score and evidence coverage", () => {
    const requirements: Requirement[] = [
      { key: "cost", requirement: "Rent <= $4500", weight: 10, hardConstraint: false, expectedValue: { max: 4500 } },
      { key: "sunlight", requirement: "Morning sunlight", weight: 10, hardConstraint: false, expectedValue: true },
    ];
    const findings: EvidenceFinding[] = [
      { criterionKey: "cost", value: 4100, specificity: "exact_unit", confidence: "high", sourceUrl: sampleUrl },
    ];

    const report = scoreProperty(requirements, findings);
    expect(report.matchScore).toBe(50);
    expect(report.evidenceCoverage).toBe(50);
    expect(report.unknowns).toHaveLength(1);
    expect(report.unknowns[0].criterionKey).toBe("sunlight");
  });

  test("4. A failed hard constraint -> disqualified", () => {
    const requirements: Requirement[] = [
      { key: "cost", requirement: "Rent <= $4500", weight: 10, hardConstraint: true, expectedValue: { max: 4500 } },
      { key: "parks", requirement: "Near park", weight: 10, hardConstraint: false, expectedValue: true },
    ];
    const findings: EvidenceFinding[] = [
      { criterionKey: "cost", value: 5200, specificity: "exact_unit", confidence: "high", sourceUrl: sampleUrl },
      { criterionKey: "parks", value: true, specificity: "community", confidence: "high", sourceUrl: sampleUrl },
    ];

    const report = scoreProperty(requirements, findings);
    expect(report.decisionStatus).toBe("disqualified");
    expect(report.hardBlockers).toHaveLength(1);
    expect(report.hardBlockers[0].criterionKey).toBe("cost");
  });

  test("5. An unknown hard constraint -> needs_verification", () => {
    const requirements: Requirement[] = [
      { key: "laundry", requirement: "In-unit laundry", weight: 7, hardConstraint: true, expectedValue: true },
      { key: "parks", requirement: "Near park", weight: 4, hardConstraint: false, expectedValue: true },
    ];
    const findings: EvidenceFinding[] = [
      { criterionKey: "parks", value: true, specificity: "community", confidence: "high", sourceUrl: sampleUrl },
    ];

    const report = scoreProperty(requirements, findings);
    expect(report.decisionStatus).toBe("needs_verification");
  });

  test("6. High-confidence community-level finding must not satisfy an exact-unit requirement", () => {
    const requirements: Requirement[] = [
      {
        key: "flooring",
        requirement: "Hardwood flooring in living room",
        weight: 7,
        hardConstraint: false,
        requiredSpecificity: "exact_unit",
        expectedValue: true,
      },
    ];
    const findings: EvidenceFinding[] = [
      {
        criterionKey: "flooring",
        value: true,
        specificity: "community",
        confidence: "high",
        sourceUrl: sampleUrl,
        sourceExcerpt: "Model units feature luxury plank flooring",
      },
    ];

    const report = scoreProperty(requirements, findings);
    const evalItem = report.evaluations[0];
    expect(evalItem.status).not.toBe("met");
    expect(evalItem.status).toBe("unknown");
    expect(evalItem.nextAction).toBeTruthy();
  });

  test("7. Conflicting evidence -> conflict, never silently choose one", () => {
    const requirements: Requirement[] = [
      { key: "laundry", requirement: "In-unit washer/dryer", weight: 7, hardConstraint: true, expectedValue: true },
    ];
    const findings: EvidenceFinding[] = [
      { criterionKey: "laundry", value: true, specificity: "exact_unit", confidence: "high", sourceUrl: sampleUrl, sourceExcerpt: "In-unit W/D" },
      { criterionKey: "laundry", value: false, specificity: "exact_unit", confidence: "high", sourceUrl: sampleUrl, sourceExcerpt: "Shared laundry room on floor 2" },
    ];

    const report = scoreProperty(requirements, findings);
    expect(report.evaluations[0].status).toBe("conflict");
    expect(report.evaluations[0].score).toBe(0);
    expect(report.decisionStatus).toBe("needs_verification");
  });

  test("8. Zero applicable criteria -> return a validation error, not NaN", () => {
    expect(() => scoreProperty([], [])).toThrow();
    expect(() =>
      scoreProperty(
        [{ key: "parks", requirement: "Near park", weight: 0, hardConstraint: false }],
        []
      )
    ).toThrow();
  });

  test("9. Reordering input criteria must not change the score", () => {
    const reqA: Requirement = { key: "cost", requirement: "Rent <= 4500", weight: 10, hardConstraint: false, expectedValue: { max: 4500 } };
    const reqB: Requirement = { key: "parking", requirement: "Parking", weight: 6, hardConstraint: false, expectedValue: true };
    const reqC: Requirement = { key: "sunlight", requirement: "Sunlight", weight: 7, hardConstraint: false, expectedValue: true };

    const findings: EvidenceFinding[] = [
      { criterionKey: "cost", value: 4000, specificity: "exact_unit", confidence: "high", sourceUrl: sampleUrl },
      { criterionKey: "parking", value: false, specificity: "property_wide", confidence: "high", sourceUrl: sampleUrl },
    ];

    const report1 = scoreProperty([reqA, reqB, reqC], findings);
    const report2 = scoreProperty([reqC, reqA, reqB], findings);

    expect(report1.matchScore).toBe(report2.matchScore);
    expect(report1.evidenceCoverage).toBe(report2.evidenceCoverage);
    expect(report1.decisionStatus).toBe(report2.decisionStatus);
  });

  test("10. Every result must include a human-readable finding and, where appropriate, a next action", () => {
    const requirements: Requirement[] = [
      { key: "cost", requirement: "Rent <= 4500", weight: 10, hardConstraint: false, expectedValue: { max: 4500 } },
      { key: "sunlight", requirement: "Morning sunlight", weight: 7, hardConstraint: false, expectedValue: true },
    ];
    const findings: EvidenceFinding[] = [
      { criterionKey: "cost", value: 4200, specificity: "exact_unit", confidence: "high", sourceUrl: sampleUrl },
    ];

    const report = scoreProperty(requirements, findings);
    for (const item of report.evaluations) {
      expect(item.finding.trim().length).toBeGreaterThan(0);
      if (item.status !== "met") {
        expect(item.nextAction && item.nextAction.trim().length > 0).toBe(true);
      }
    }
  });
});

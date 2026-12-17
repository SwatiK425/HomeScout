import {
  CriterionEvaluation,
  CriterionStatus,
  DecisionStatus,
  EvidenceFinding,
  PropertyReport,
  Requirement,
  SpecificityLevel,
} from "./types";

const SPECIFICITY_RANK: Record<SpecificityLevel, number> = {
  inferred: 1,
  community: 2,
  property_wide: 3,
  exact_unit: 4,
};

function meetsSpecificity(
  actual: SpecificityLevel,
  required?: SpecificityLevel
): boolean {
  if (!required) return true;
  return SPECIFICITY_RANK[actual] >= SPECIFICITY_RANK[required];
}

function evaluateValueMatch(
  findingValue: unknown,
  expectedValue: unknown
): "met" | "partial" | "not_met" {
  if (expectedValue === undefined || expectedValue === null) {
    if (typeof findingValue === "boolean") {
      return findingValue ? "met" : "not_met";
    }
    return findingValue !== null && findingValue !== undefined
      ? "met"
      : "not_met";
  }

  // Range / numeric comparison e.g. { max: 4500 } or { min: 2 }
  if (
    typeof expectedValue === "object" &&
    expectedValue !== null &&
    !Array.isArray(expectedValue)
  ) {
    const rule = expectedValue as {
      max?: number;
      min?: number;
      partialMax?: number;
      partialMin?: number;
    };
    if (typeof findingValue === "number") {
      const aboveMin = rule.min === undefined || findingValue >= rule.min;
      const belowMax = rule.max === undefined || findingValue <= rule.max;
      if (aboveMin && belowMax) return "met";

      if (rule.partialMax !== undefined && findingValue <= rule.partialMax) {
        return "partial";
      }
      if (rule.partialMin !== undefined && findingValue >= rule.partialMin) {
        return "partial";
      }
      return "not_met";
    }
  }

  // Direct equality check (boolean, string, number)
  if (findingValue === expectedValue) return "met";
  return "not_met";
}

function scoreCriterion(
  req: Requirement,
  allFindings: EvidenceFinding[]
): CriterionEvaluation {
  const matchingFindings = allFindings.filter(
    (f) => f.criterionKey === req.key
  );

  // 1. No evidence at all
  if (matchingFindings.length === 0) {
    return {
      criterionKey: req.key,
      status: "unknown",
      score: 0,
      finding: `No evidence found in listing for "${req.requirement}".`,
      nextAction: `Ask the leasing office or inspect the listing/unit directly to confirm: ${req.requirement}.`,
      evidence: [],
    };
  }

  // 2. Check specificity requirement (e.g., community finding cannot satisfy exact_unit)
  const validSpecificityFindings = matchingFindings.filter((f) =>
    meetsSpecificity(f.specificity, req.requiredSpecificity)
  );

  if (validSpecificityFindings.length === 0) {
    const highestSpec = matchingFindings[0].specificity;
    return {
      criterionKey: req.key,
      status: "unknown",
      score: 0,
      finding: `Only ${highestSpec.replace("_", "-")} evidence found, which does not verify unit-level requirement: "${req.requirement}".`,
      nextAction: `Request unit-specific photos, floor plan, or written confirmation from the landlord for: ${req.requirement}.`,
      evidence: matchingFindings,
    };
  }

  // 3. Evaluate each valid finding to detect conflicts
  const outcomes = validSpecificityFindings.map((f) =>
    evaluateValueMatch(f.value, req.expectedValue)
  );
  const uniqueOutcomes = new Set(outcomes);

  if (uniqueOutcomes.size > 1) {
    return {
      criterionKey: req.key,
      status: "conflict",
      score: 0,
      finding: `Conflicting evidence found for "${req.requirement}" across listing sources.`,
      nextAction: `Verify directly with the leasing agent which claim applies to the available unit for: ${req.requirement}.`,
      evidence: validSpecificityFindings,
    };
  }

  const resolvedOutcome = outcomes[0];

  if (resolvedOutcome === "met") {
    const sample = validSpecificityFindings[0];
    return {
      criterionKey: req.key,
      status: "met",
      score: 1,
      finding:
        sample.sourceExcerpt ??
        `Verified "${req.requirement}" (${String(sample.value)}).`,
      evidence: validSpecificityFindings,
    };
  }

  if (resolvedOutcome === "partial") {
    return {
      criterionKey: req.key,
      status: "partial",
      score: 0.5,
      finding: `Partially satisfies "${req.requirement}" (${String(validSpecificityFindings[0].value)}).`,
      nextAction: `Confirm whether the partial match for "${req.requirement}" is acceptable or negotiable.`,
      evidence: validSpecificityFindings,
    };
  }

  return {
    criterionKey: req.key,
    status: "not_met",
    score: 0,
    finding: `Does not meet "${req.requirement}" (found: ${String(validSpecificityFindings[0].value)}).`,
    nextAction: `Confirm if an alternative unit or concession is available for: ${req.requirement}.`,
    evidence: validSpecificityFindings,
  };
}

export function scoreProperty(
  requirements: Requirement[],
  findings: EvidenceFinding[]
): PropertyReport {
  const applicable = requirements.filter((r) => r.weight > 0);

  if (applicable.length === 0) {
    throw new Error(
      "Validation error: At least one applicable criterion with weight > 0 is required."
    );
  }

  const totalWeight = applicable.reduce((sum, r) => sum + r.weight, 0);

  const evaluations = applicable.map((req) => scoreCriterion(req, findings));

  // Match score: 100 * sum(w_i * s_i) / sum(w_i)
  const weightedScoreSum = applicable.reduce((sum, req, idx) => {
    return sum + req.weight * evaluations[idx].score;
  }, 0);
  const matchScore = Math.round((100 * weightedScoreSum) / totalWeight * 100) / 100;

  // Evidence coverage: 100 * sum(w_i * 1(known_i)) / sum(w_i)
  const knownStatuses: CriterionStatus[] = ["met", "partial", "not_met"];
  const knownWeightSum = applicable.reduce((sum, req, idx) => {
    const isKnown = knownStatuses.includes(evaluations[idx].status);
    return sum + (isKnown ? req.weight : 0);
  }, 0);
  const evidenceCoverage =
    Math.round((100 * knownWeightSum) / totalWeight * 100) / 100;

  // Hard constraints & decision status
  const hardBlockers: CriterionEvaluation[] = [];
  let hasUnverifiedHardConstraint = false;

  applicable.forEach((req, idx) => {
    if (!req.hardConstraint) return;
    const ev = evaluations[idx];
    if (ev.status === "not_met") {
      hardBlockers.push(ev);
    } else if (ev.status === "unknown" || ev.status === "conflict") {
      hasUnverifiedHardConstraint = true;
    }
  });

  let decisionStatus: DecisionStatus = "eligible";
  if (hardBlockers.length > 0) {
    decisionStatus = "disqualified";
  } else if (hasUnverifiedHardConstraint) {
    decisionStatus = "needs_verification";
  }

  const unknowns = evaluations.filter(
    (ev) => ev.status === "unknown" || ev.status === "conflict"
  );

  return {
    matchScore,
    evidenceCoverage,
    decisionStatus,
    hardBlockers,
    unknowns,
    evaluations,
  };
}

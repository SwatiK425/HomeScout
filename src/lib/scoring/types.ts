export type CriterionStatus =
  | "met"
  | "partial"
  | "not_met"
  | "unknown"
  | "conflict";

export type Requirement = {
  key: string;
  requirement: string;
  weight: number;
  hardConstraint: boolean;
};

export type EvidenceFinding = {
  criterionKey: string;
  value: unknown;
  specificity:
    | "exact_unit"
    | "property_wide"
    | "community"
    | "inferred";
  confidence: "high" | "medium" | "low";
  sourceUrl: string;
  sourceExcerpt?: string;
};

export type CriterionEvaluation = {
  criterionKey: string;
  status: CriterionStatus;
  score: 0 | 0.5 | 1;
  finding: string;
  nextAction?: string;
};

export type PropertyScoreInput = {
  requirements: Requirement[];
  findings: EvidenceFinding[];
};

export type PropertyScoreResult = {
  totalScore: number;
  passedHardConstraints: boolean;
  evaluations: CriterionEvaluation[];
};

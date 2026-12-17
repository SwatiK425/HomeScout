import { test } from "vitest";
import { scoreProperty } from "./src/lib/scoring/score-property";
import { DEFAULT_REQUIREMENTS } from "./src/config/default-requirements";

test("print demo report", () => {
  const report = scoreProperty(DEFAULT_REQUIREMENTS, [
    {
      criterionKey: "cost",
      value: true,
      specificity: "exact_unit",
      confidence: "high",
      sourceUrl: "https://example.com",
      sourceExcerpt: "$4,200/mo",
    },
    {
      criterionKey: "layout",
      value: true,
      specificity: "exact_unit",
      confidence: "high",
      sourceUrl: "https://example.com",
      sourceExcerpt: "2 Bed / 2 Bath",
    },
    {
      criterionKey: "flooring",
      value: true,
      specificity: "community",
      confidence: "high",
      sourceUrl: "https://example.com",
      sourceExcerpt: "Model units have hardwood",
    },
  ]);

  console.log(JSON.stringify(report, null, 2));
});

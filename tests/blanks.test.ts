import { describe, expect, it } from "vitest";
import {
  deriveVariablesFromBody,
  fillTemplateBlanks,
  validateUserBlankName,
} from "@/lib/blanks";

describe("fillTemplateBlanks", () => {
  it("updates repeated blanks across casing and underscores with a single value", () => {
    const body =
      "Hello [Audience], please review [target_audience] notes for [ audience ].";
    const result = fillTemplateBlanks(body, {
      audience: "Priya",
      "target audience": "team",
    });

    expect(result.filledText).toBe(
      "Hello Priya, please review team notes for Priya."
    );
    expect(result.unfilledBlanks).toEqual([]);
  });

  it("reports unfilled blanks once when empty or whitespace", () => {
    const body = "Write to [reader] in [tone] tone. Remind [Reader] clearly.";
    const result = fillTemplateBlanks(body, {
      reader: "   ",
    });

    expect(result.filledText).toBe(body);
    expect(result.unfilledBlanks).toEqual(["reader", "tone"]);
  });

  it("preserves special replacement characters, symbols, Telugu, and Hindi safely", () => {
    const body = "Translate [topic] into [language] with price [amount].";
    const result = fillTemplateBlanks(body, {
      topic: "తెలుగు పాఠం & हिंदी कविता ($& $1 $')",
      language: "English — [exact] \\n style",
      amount: "₹1,500 / $20*",
    });

    expect(result.filledText).toBe(
      "Translate తెలుగు పాఠం & हिंदी कविता ($& $1 $') into English — [exact] \\n style with price ₹1,500 / $20*."
    );
    expect(result.unfilledBlanks).toEqual([]);
  });
});

describe("deriveVariablesFromBody and validateUserBlankName", () => {
  it("preserves existing hints and examples while adding defaults for new blanks", () => {
    const derived = deriveVariablesFromBody(
      "Write to [reader] about [new topic] in [tone].",
      [
        { name: "reader", hint: "Recipient role", example: "Professor" },
        { name: "removed", hint: "Should drop", example: "Unused" },
      ]
    );

    expect(derived).toEqual([
      { name: "reader", hint: "Recipient role", example: "Professor" },
      {
        name: "new topic",
        hint: "Fill in new topic",
        example: "Your new topic",
      },
      { name: "tone", hint: "Fill in tone", example: "Your tone" },
    ]);
  });

  it("validates user-created blank names for length, brackets, and line breaks", () => {
    expect(validateUserBlankName("  audience role  ")).toEqual({
      ok: true,
      name: "audience role",
    });
    expect(validateUserBlankName("తెలుగు అంశం")).toEqual({
      ok: true,
      name: "తెలుగు అంశం",
    });
    expect(validateUserBlankName("   ").ok).toBe(false);
    expect(validateUserBlankName("line1\nline2").ok).toBe(false);
    expect(validateUserBlankName("has [bracket]").ok).toBe(false);
    expect(validateUserBlankName("a".repeat(61)).ok).toBe(false);
  });
});

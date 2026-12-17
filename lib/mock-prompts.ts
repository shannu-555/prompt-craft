import { DomainConfig, UserType } from "./domains";

export type PromptVariant = "quick" | "detailed" | "askFirst";

export interface GeneratedPromptCard {
  variant: PromptVariant;
  label: string;
  subtitle: string;
  badge: string;
  promptText: string;
}

export interface PromptBuildInput {
  domain: DomainConfig;
  userType: UserType;
  idea: string;
  answers: Record<string, string>;
}

function getAnswerOrBlank(
  answers: Record<string, string>,
  questionId: string,
  blankLabel: string
): string {
  const value = answers[questionId]?.trim();
  return value ? value : blankLabel;
}

function getRoleLine(userType: UserType): string {
  return userType === "student" ? "a college student" : "a working professional";
}

function formatPastedTextSection(domain: DomainConfig): string {
  if (!domain.requiresPastedTextBlank) {
    return "";
  }
  return "\n\nText to work on:\n[paste your text here]";
}

function buildQuickPrompt({
  domain,
  userType,
  idea,
  answers,
}: PromptBuildInput): string {
  const cleanIdea = idea.trim();
  const toneDefault = domain.defaultTone[userType];
  const pasteSection = formatPastedTextSection(domain);

  if (domain.id === "improve-edit") {
    const textKind = getAnswerOrBlank(answers, "textKind", "[type of text]");
    const whatToChange = getAnswerOrBlank(
      answers,
      "whatToChange",
      "[what to improve]"
    );
    return `You are a helpful editor. I am ${getRoleLine(userType)} working on ${textKind}.
Task: ${cleanIdea}
Focus on: ${whatToChange}.
Use a ${toneDefault.toLowerCase()} tone and keep the language plain and clear. Present the revised version followed by a short bullet list of what changed.${pasteSection}`;
  }

  if (domain.id === "summarize") {
    const contentKind = getAnswerOrBlank(
      answers,
      "contentKind",
      "[type of content]"
    );
    const audience = getAnswerOrBlank(answers, "audience", "[audience]");
    const format = getAnswerOrBlank(answers, "format", "[format]");
    return `Summarize this ${contentKind} for ${audience}.
Goal: ${cleanIdea}
Format: ${format}.
Keep it accurate, use plain English, and tell me if anything in the source is unclear.${pasteSection}`;
  }

  if (domain.id === "learn-study") {
    const level = getAnswerOrBlank(answers, "level", "[your level]");
    const style = getAnswerOrBlank(answers, "style", "[learning style]");
    return `Teach me about this topic: ${cleanIdea}
My level: ${level}.
Style: ${style}.
Keep the explanation clear and easy to follow (${toneDefault.toLowerCase()}), and point out any parts I should practice.`;
  }

  if (domain.id === "brainstorm-plan") {
    const goal = getAnswerOrBlank(answers, "goal", "[goal]");
    const deadline = getAnswerOrBlank(answers, "deadline", "[deadline]");
    return `Help me with this task as ${getRoleLine(userType)}: ${cleanIdea}
Main goal: ${goal}.
Timeline: ${deadline}.
Format the answer as clear, numbered steps in plain English.`;
  }

  const reader =
    getAnswerOrBlank(
      answers,
      "reader",
      answers.audience?.trim() ? answers.audience.trim() : "[audience]"
    );
  const tone = getAnswerOrBlank(answers, "tone", toneDefault);
  const lengthOrFormat =
    domain.id === "write-draft"
      ? getAnswerOrBlank(answers, "length", "[length]")
      : getAnswerOrBlank(answers, "format", "[format]");

  return `Help me with this task as ${getRoleLine(userType)}: ${cleanIdea}
Audience: ${reader}.
Tone: ${tone}.
Format / length: ${lengthOrFormat}.
Use plain English and keep the message clear from the first line.`;
}

function buildDetailedPrompt({
  domain,
  userType,
  idea,
  answers,
}: PromptBuildInput): string {
  const cleanIdea = idea.trim();
  const roleLine = getRoleLine(userType);
  const toneDefault = domain.defaultTone[userType];
  const pasteSection = formatPastedTextSection(domain);

  const detailsLines = domain.questions.map((question) => {
    const answer = getAnswerOrBlank(answers, question.id, question.blankLabel);
    const shortLabel = question.label.replace(/\s*\(No need to paste it here\)/i, "");
    return `- ${shortLabel} ${answer}`;
  });

  const avoidLine =
    userType === "student"
      ? "Do not invent facts, quotes, or sources, and do not write something meant to pass off AI work as my own original research."
      : "Do not invent facts, numbers, dates, or commitments that I did not give you.";

  const formatExpectation =
    domain.id === "improve-edit"
      ? "Show the improved draft first, then list 3 short notes explaining the key edits."
      : domain.id === "summarize"
        ? "Start with a 2-sentence overview, then give clear sections matching the requested format."
        : "Structure the response with clear headings or short bullet points so it is easy to review.";

  return `Context: I am ${roleLine} using ${domain.name}.
Goal: ${cleanIdea}

Details and constraints:
${detailsLines.join("\n")}
- Default tone: ${toneDefault}

Instructions:
1. Keep my intent and use plain, clear English.
2. ${formatExpectation}
3. ${avoidLine}
4. If important details are missing or you are unsure about something, say so clearly and mark what I should fill in.${pasteSection}`;
}

function buildAskFirstPrompt({
  domain,
  userType,
  idea,
  answers,
}: PromptBuildInput): string {
  const cleanIdea = idea.trim();
  const roleLine = getRoleLine(userType);
  const pasteSection = formatPastedTextSection(domain);

  const knownDetails = domain.questions
    .map((question) => {
      const value = answers[question.id]?.trim();
      if (!value) return null;
      const shortLabel = question.label.replace(/\s*\(No need to paste it here\)/i, "");
      return `- ${shortLabel} ${value}`;
    })
    .filter((line): line is string => line !== null);

  const knownBlock =
    knownDetails.length > 0
      ? `\n\nWhat I already know:\n${knownDetails.join("\n")}`
      : "\n\nWhat is still open: Feel free to ask about audience, tone, limits, or format.";

  return `I am ${roleLine} and I want help with this task: ${cleanIdea}${knownBlock}

Before you write the final answer:
1. Ask me 3 to 5 short, easy questions to fill in any missing context.
2. Wait for my reply before drafting the full result.
3. Once I answer, give me a clear, well-structured response in plain English and tell me if you are unsure about anything.${pasteSection}`;
}

export function buildMockPrompts(input: PromptBuildInput): GeneratedPromptCard[] {
  return [
    {
      variant: "quick",
      label: "Quick",
      subtitle: "Best for simple, everyday tasks",
      badge: "Fast",
      promptText: buildQuickPrompt(input),
    },
    {
      variant: "detailed",
      label: "Detailed",
      subtitle: "Best for important work with clear rules",
      badge: "Structured",
      promptText: buildDetailedPrompt(input),
    },
    {
      variant: "askFirst",
      label: "Ask Me First",
      subtitle: "Best when your idea is still rough",
      badge: "Guided",
      promptText: buildAskFirstPrompt(input),
    },
  ];
}

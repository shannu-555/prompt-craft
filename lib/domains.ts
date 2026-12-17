export type UserType = "student" | "professional";

export type DomainIconName =
  | "pen"
  | "sparkles"
  | "book"
  | "list"
  | "lightbulb"
  | "compass";

export interface DomainQuestion {
  id: string;
  label: string;
  blankLabel: string;
  placeholder: Record<UserType, string>;
  required?: boolean;
}

export interface DomainExample {
  title: string;
  idea: string;
}

export interface DomainConfig {
  id: string;
  name: string;
  icon: DomainIconName;
  description: string;
  requiresPastedTextBlank?: boolean;
  defaultTone: Record<UserType, string>;
  examples: Record<UserType, DomainExample>;
  questions: DomainQuestion[];
}

export const USER_TYPE_OPTIONS: Record<
  UserType,
  {
    label: string;
    shortDescription: string;
    defaultTone: string;
  }
> = {
  student: {
    label: "Student",
    shortDescription: "Study, exams, essays, and internships",
    defaultTone: "Clear, curious, and focused on learning",
  },
  professional: {
    label: "Professional",
    shortDescription: "Emails, reports, meetings, and work plans",
    defaultTone: "Clear, polite, and ready for work",
  },
};

export const DOMAINS: DomainConfig[] = [
  {
    id: "write-draft",
    name: "Write & Draft",
    icon: "pen",
    description: "Write emails, applications, essays, or messages from scratch.",
    defaultTone: {
      student: "Polite, clear, and honest",
      professional: "Warm, concise, and professional",
    },
    examples: {
      student: {
        title: "Internship application",
        idea: "Draft an email to apply for a summer internship at a small design studio, highlighting two class projects I built.",
      },
      professional: {
        title: "Client email",
        idea: "Write a calm update email to a client letting them know the delivery date moved by four days and share the new schedule.",
      },
    },
    questions: [
      {
        id: "reader",
        label: "Who will read this?",
        blankLabel: "[reader]",
        placeholder: {
          student: "e.g. A hiring manager or course professor",
          professional: "e.g. A client, manager, or team",
        },
      },
      {
        id: "tone",
        label: "What tone do you want?",
        blankLabel: "[tone]",
        placeholder: {
          student: "e.g. Polite, clear, and eager to learn",
          professional: "e.g. Warm, direct, and professional",
        },
      },
      {
        id: "length",
        label: "How long should it be?",
        blankLabel: "[length]",
        placeholder: {
          student: "e.g. 150 words or 2 short paragraphs",
          professional: "e.g. Under 120 words, easy to scan",
        },
      },
    ],
  },
  {
    id: "improve-edit",
    name: "Improve & Edit",
    icon: "sparkles",
    description: "Make existing writing clearer, shorter, or easier to read.",
    requiresPastedTextBlank: true,
    defaultTone: {
      student: "Clear, natural, and true to your own voice",
      professional: "Sharp, clear, and easy to scan",
    },
    examples: {
      student: {
        title: "Fix an essay",
        idea: "Improve the flow and clarity of my essay introduction without changing my main point.",
      },
      professional: {
        title: "Polish a report",
        idea: "Tighten my quarterly report so leaders can understand the key risks and next steps quickly.",
      },
    },
    questions: [
      {
        id: "textKind",
        label: "What is the text? (No need to paste it here)",
        blankLabel: "[type of text]",
        placeholder: {
          student: "e.g. A 3-paragraph history essay introduction",
          professional: "e.g. A 2-page quarterly project report",
        },
      },
      {
        id: "whatToChange",
        label: "What should change?",
        blankLabel: "[what to improve]",
        placeholder: {
          student: "e.g. Simpler sentences and smoother transitions",
          professional: "e.g. Shorter paragraphs and a clearer opening",
        },
      },
      {
        id: "whatMustStay",
        label: "What must stay the same?",
        blankLabel: "[what to keep]",
        placeholder: {
          student: "e.g. My main argument and cited examples",
          professional: "e.g. The numbers, dates, and final recommendation",
        },
      },
    ],
  },
  {
    id: "learn-study",
    name: "Learn & Study",
    icon: "book",
    description: "Understand tricky topics step by step or test yourself.",
    defaultTone: {
      student: "Patient, encouraging, and step by step",
      professional: "Practical, clear, and focused on real use",
    },
    examples: {
      student: {
        title: "Explain recursion, quiz me",
        idea: "Explain recursion with a simple everyday example, then quiz me with 3 short practice questions.",
      },
      professional: {
        title: "Learn a new tool",
        idea: "Teach me the basics of SQL joins using practical workplace examples so I can pull weekly reports.",
      },
    },
    questions: [
      {
        id: "level",
        label: "What is your current level?",
        blankLabel: "[your level]",
        placeholder: {
          student: "e.g. Complete beginner or second-year student",
          professional: "e.g. Good with spreadsheets, new to SQL",
        },
      },
      {
        id: "goal",
        label: "What is your learning goal?",
        blankLabel: "[learning goal]",
        placeholder: {
          student: "e.g. Understand the core idea well enough to solve problems",
          professional: "e.g. Use it confidently in weekly team tasks",
        },
      },
      {
        id: "style",
        label: "How would you like to learn?",
        blankLabel: "[learning style]",
        placeholder: {
          student: "e.g. Plain analogy first, then a short self-quiz",
          professional: "e.g. Short steps with real examples and a checklist",
        },
      },
    ],
  },
  {
    id: "summarize",
    name: "Summarize",
    icon: "list",
    description: "Turn long notes, readings, or meetings into clear takeaways.",
    requiresPastedTextBlank: true,
    defaultTone: {
      student: "Simple, accurate, and easy to review",
      professional: "Concise, neutral, and action-oriented",
    },
    examples: {
      student: {
        title: "Lecture notes",
        idea: "Turn my biology lecture notes into key concepts, plain definitions, and 5 quick review questions.",
      },
      professional: {
        title: "Meeting notes",
        idea: "Summarize our product meeting notes into key decisions, open questions, and next steps by owner.",
      },
    },
    questions: [
      {
        id: "contentKind",
        label: "What is the content? (No need to paste it here)",
        blankLabel: "[type of content]",
        placeholder: {
          student: "e.g. 4 pages of biology lecture notes",
          professional: "e.g. Transcript from a 45-minute client call",
        },
      },
      {
        id: "audience",
        label: "Who is the summary for?",
        blankLabel: "[audience]",
        placeholder: {
          student: "e.g. Me, reviewing for Friday's exam",
          professional: "e.g. Teammates who missed the meeting",
        },
      },
      {
        id: "format",
        label: "What format do you prefer?",
        blankLabel: "[format]",
        placeholder: {
          student: "e.g. Bullet points with bold key terms",
          professional: "e.g. 3-line summary plus bulleted action items",
        },
      },
    ],
  },
  {
    id: "brainstorm-plan",
    name: "Brainstorm & Plan",
    icon: "lightbulb",
    description: "Explore fresh ideas or break a big goal into clear steps.",
    defaultTone: {
      student: "Realistic, motivating, and well paced",
      professional: "Structured, practical, and realistic",
    },
    examples: {
      student: {
        title: "Project ideas, study plan",
        idea: "Build a realistic 10-day study plan for two upcoming exams that leaves time for practice tests.",
      },
      professional: {
        title: "Campaign ideas, work plan",
        idea: "Brainstorm 5 low-budget launch ideas for a new feature and outline a 2-week rollout plan.",
      },
    },
    questions: [
      {
        id: "goal",
        label: "What is your main goal?",
        blankLabel: "[goal]",
        placeholder: {
          student: "e.g. Finish my project draft and practice questions on time",
          professional: "e.g. Pick one strong direction and map out week-one tasks",
        },
      },
      {
        id: "limits",
        label: "What limits or rules apply?",
        blankLabel: "[limits]",
        placeholder: {
          student: "e.g. Only 2 hours free each evening",
          professional: "e.g. Small budget and a 2-person team",
        },
      },
      {
        id: "deadline",
        label: "What is your deadline?",
        blankLabel: "[deadline]",
        placeholder: {
          student: "e.g. Next Friday",
          professional: "e.g. End of this month",
        },
      },
    ],
  },
  {
    id: "other",
    name: "Other",
    icon: "compass",
    description: "For any other writing, organizing, or thinking task.",
    defaultTone: {
      student: "Clear, helpful, and easy to follow",
      professional: "Clear, direct, and structured",
    },
    examples: {
      student: {
        title: "Compare course options",
        idea: "Help me compare two elective courses based on workload, skills I will learn, and project types.",
      },
      professional: {
        title: "Prepare for a 1-on-1",
        idea: "Help me organize calm talking points for a 1-on-1 meeting about shifting project priorities.",
      },
    },
    questions: [
      {
        id: "audience",
        label: "Who is this for?",
        blankLabel: "[audience]",
        placeholder: {
          student: "e.g. Just me, or my study group",
          professional: "e.g. My manager or cross-team stakeholders",
        },
      },
      {
        id: "tone",
        label: "What tone fits best?",
        blankLabel: "[tone]",
        placeholder: {
          student: "e.g. Simple, clear, and encouraging",
          professional: "e.g. Calm, direct, and constructive",
        },
      },
      {
        id: "format",
        label: "How should the answer look?",
        blankLabel: "[format]",
        placeholder: {
          student: "e.g. A side-by-side list with pros and cons",
          professional: "e.g. Numbered talking points with short examples",
        },
      },
    ],
  },
];

export function getDomainById(domainId: string | null | undefined): DomainConfig | undefined {
  if (!domainId) return undefined;
  return DOMAINS.find((domain) => domain.id === domainId);
}

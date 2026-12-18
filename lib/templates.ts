import { z } from "zod";
import { deriveVariablesFromBody, type PromptVariable } from "./blanks";
import { DOMAINS } from "./domains";

z.config({ jitless: true });

export const MAX_TEMPLATES_PER_USER = 100;
export const MAX_TEMPLATE_TITLE_LENGTH = 120;
export const MAX_TEMPLATE_BODY_LENGTH = 8_000;

export const TEMPLATE_VARIANTS = ["quick", "detailed", "askFirst"] as const;
export type TemplateVariant = (typeof TEMPLATE_VARIANTS)[number];

const VALID_DOMAIN_IDS = new Set(DOMAINS.map((domain) => domain.id));

export interface SavedTemplate {
  id: string;
  domain: string;
  variant: TemplateVariant;
  title: string;
  body: string;
  variables: PromptVariable[];
  created_at: string;
  updated_at: string;
}

const VariableHintInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  hint: z.string().trim().max(240).optional().default(""),
  example: z.string().trim().max(240).optional().default(""),
});

export const CreateTemplateSchema = z
  .object({
    domain: z
      .string()
      .trim()
      .refine((value) => VALID_DOMAIN_IDS.has(value), {
        message: "Please choose a valid domain.",
      }),
    variant: z.enum(TEMPLATE_VARIANTS, {
      error: "Please choose a valid prompt style.",
    }),
    title: z
      .string()
      .trim()
      .min(1, "Please give your template a name.")
      .max(
        MAX_TEMPLATE_TITLE_LENGTH,
        `Template name must be ${MAX_TEMPLATE_TITLE_LENGTH} characters or fewer.`
      ),
    body: z
      .string()
      .trim()
      .min(1, "Template text cannot be empty.")
      .max(
        MAX_TEMPLATE_BODY_LENGTH,
        `Template text must be ${MAX_TEMPLATE_BODY_LENGTH} characters or fewer.`
      ),
    variables: z.array(VariableHintInputSchema).max(40).optional().default([]),
  })
  .strict();

export const UpdateTemplateSchema = z
  .object({
    domain: z
      .string()
      .trim()
      .refine((value) => VALID_DOMAIN_IDS.has(value), {
        message: "Please choose a valid domain.",
      })
      .optional(),
    title: z
      .string()
      .trim()
      .min(1, "Please give your template a name.")
      .max(
        MAX_TEMPLATE_TITLE_LENGTH,
        `Template name must be ${MAX_TEMPLATE_TITLE_LENGTH} characters or fewer.`
      ),
    body: z
      .string()
      .trim()
      .min(1, "Template text cannot be empty.")
      .max(
        MAX_TEMPLATE_BODY_LENGTH,
        `Template text must be ${MAX_TEMPLATE_BODY_LENGTH} characters or fewer.`
      ),
    variables: z.array(VariableHintInputSchema).max(40).optional().default([]),
  })
  .strict();

export const UuidParamSchema = z.string().uuid();

export function prepareCreateTemplatePayload(rawInput: unknown) {
  const parsed = CreateTemplateSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Please check your template details.",
    };
  }

  const derivedVariables = deriveVariablesFromBody(
    parsed.data.body,
    parsed.data.variables
  );

  return {
    ok: true as const,
    data: {
      domain: parsed.data.domain,
      variant: parsed.data.variant,
      title: parsed.data.title,
      body: parsed.data.body,
      variables: derivedVariables,
    },
  };
}

export function prepareUpdateTemplatePayload(
  rawInput: unknown,
  existingHints: ReadonlyArray<Partial<PromptVariable>> = []
) {
  const parsed = UpdateTemplateSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Please check your template details.",
    };
  }

  // Prefer hints supplied in the edit payload, falling back to previously stored hints.
  const combinedHints = [
    ...parsed.data.variables,
    ...existingHints,
  ];
  const derivedVariables = deriveVariablesFromBody(
    parsed.data.body,
    combinedHints
  );

  return {
    ok: true as const,
    data: {
      ...(parsed.data.domain ? { domain: parsed.data.domain } : {}),
      title: parsed.data.title,
      body: parsed.data.body,
      variables: derivedVariables,
    },
  };
}

export function sanitizeTemplateRow(rawRow: Record<string, unknown>): SavedTemplate {
  const rawVars = Array.isArray(rawRow.variables)
    ? (rawRow.variables as Array<Partial<PromptVariable>>)
    : [];
  const body = typeof rawRow.body === "string" ? rawRow.body : "";

  return {
    id: String(rawRow.id ?? ""),
    domain: String(rawRow.domain ?? "other"),
    variant: TEMPLATE_VARIANTS.includes(rawRow.variant as TemplateVariant)
      ? (rawRow.variant as TemplateVariant)
      : "quick",
    title: typeof rawRow.title === "string" ? rawRow.title : "",
    body,
    variables: deriveVariablesFromBody(body, rawVars),
    created_at:
      typeof rawRow.created_at === "string" ? rawRow.created_at : "",
    updated_at:
      typeof rawRow.updated_at === "string" ? rawRow.updated_at : "",
  };
}

import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), false);

interface CheckResult {
  name: string;
  status: "PASS" | "FAIL" | "INFO";
  detail: string;
}

const REQUIRED_ENV_NAMES = [
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "USAGE_HASH_SECRET",
  "NEXT_PUBLIC_SITE_URL",
  "NEXT_PUBLIC_CONTACT_EMAIL",
] as const;

const OPTIONAL_ENV_NAMES = [
  "GEMINI_FALLBACK_MODEL",
  "TRUSTED_CLIENT_IP_HEADER",
] as const;

const FORBIDDEN_PUBLIC_WORDS = ["SECRET", "PASSWORD", "TOKEN"] as const;

function getTrimmedEnv(name: string): string {
  return process.env[name]?.trim() ?? "";
}

function validateSupabaseUrl(raw: string): string | null {
  if (!raw) return "missing or empty";
  if (raw.endsWith("/")) return "must not have a trailing slash";

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return "must be a valid URL";
  }

  if (parsed.protocol !== "https:") {
    return "must use https://";
  }
  if (!/^[a-z0-9-]+\.supabase\.co$/i.test(parsed.hostname)) {
    return "must match https://<ref>.supabase.co";
  }
  if (parsed.pathname !== "/" || parsed.search !== "" || parsed.hash !== "") {
    return "must not include a path, query, or hash (such as /rest/v1)";
  }

  return null;
}

function validateSiteUrl(raw: string, requireHttps: boolean): string | null {
  if (!raw) return "missing or empty";

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return "must be a valid URL";
  }

  if (requireHttps) {
    if (parsed.protocol !== "https:") {
      return "must use https:// in production";
    }
    if (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1"
    ) {
      return "must not point to localhost in production";
    }
  } else if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "must use http:// or https://";
  }

  return null;
}

function main(): void {
  const args = new Set(process.argv.slice(2));
  const productionMode =
    args.has("--production") ||
    args.has("--prod") ||
    process.env.npm_config_production === "true" ||
    process.env.NODE_ENV === "production";

  const results: CheckResult[] = [];

  for (const name of REQUIRED_ENV_NAMES) {
    const val = getTrimmedEnv(name);
    if (!val) {
      results.push({ name, status: "FAIL", detail: "missing or empty" });
      continue;
    }

    if (name === "NEXT_PUBLIC_SUPABASE_URL") {
      const err = validateSupabaseUrl(val);
      results.push({
        name,
        status: err ? "FAIL" : "PASS",
        detail: err ?? "valid https://<ref>.supabase.co",
      });
      continue;
    }

    if (name === "NEXT_PUBLIC_SITE_URL") {
      const err = validateSiteUrl(val, productionMode);
      results.push({
        name,
        status: err ? "FAIL" : "PASS",
        detail:
          err ??
          (productionMode ? "valid production https URL" : "valid site URL"),
      });
      continue;
    }

    if (name === "USAGE_HASH_SECRET") {
      const ok = val.length >= 32;
      results.push({
        name,
        status: ok ? "PASS" : "FAIL",
        detail: ok ? "length >= 32" : "must be at least 32 characters",
      });
      continue;
    }

    if (name === "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") {
      const badPrefix = val.startsWith("sb_secret_");
      results.push({
        name,
        status: badPrefix ? "FAIL" : "PASS",
        detail: badPrefix
          ? "must not start with sb_secret_"
          : "set cleanly",
      });
      continue;
    }

    if (name === "SUPABASE_SECRET_KEY") {
      const badPrefix = val.startsWith("sb_publishable_");
      results.push({
        name,
        status: badPrefix ? "FAIL" : "PASS",
        detail: badPrefix
          ? "must not start with sb_publishable_"
          : "set cleanly",
      });
      continue;
    }

    results.push({ name, status: "PASS", detail: "set" });
  }

  const pubKey = getTrimmedEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const secKey = getTrimmedEnv("SUPABASE_SECRET_KEY");
  if (pubKey && secKey && pubKey === secKey) {
    results.push({
      name: "SUPABASE_KEY_SEPARATION",
      status: "FAIL",
      detail:
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY must not be identical",
    });
  } else if (pubKey && secKey) {
    results.push({
      name: "SUPABASE_KEY_SEPARATION",
      status: "PASS",
      detail: "publishable and secret keys differ",
    });
  }

  const dangerousPublicNames = Object.keys(process.env)
    .filter((envName) => envName.startsWith("NEXT_PUBLIC_"))
    .filter((envName) => {
      const upper = envName.toUpperCase();
      return FORBIDDEN_PUBLIC_WORDS.some((word) => upper.includes(word));
    })
    .sort();

  if (dangerousPublicNames.length > 0) {
    for (const badName of dangerousPublicNames) {
      results.push({
        name: badName,
        status: "FAIL",
        detail:
          "NEXT_PUBLIC_ variable name must not contain SECRET, PASSWORD, or TOKEN",
      });
    }
  } else {
    results.push({
      name: "NEXT_PUBLIC_SECRET_NAME_GUARD",
      status: "PASS",
      detail: "no NEXT_PUBLIC_ variable contains SECRET, PASSWORD, or TOKEN",
    });
  }

  for (const name of OPTIONAL_ENV_NAMES) {
    const val = getTrimmedEnv(name);
    results.push({
      name,
      status: "INFO",
      detail: val ? "optional (set)" : "optional (unset)",
    });
  }

  console.log(
    `Environment check (${productionMode ? "production" : "development"} mode):`
  );
  for (const item of results) {
    console.log(`${item.status.padEnd(4)}  ${item.name}  (${item.detail})`);
  }

  const failCount = results.filter((r) => r.status === "FAIL").length;
  console.log(
    `Summary: ${failCount === 0 ? "PASS" : "FAIL"} (${failCount} failed)`
  );

  if (failCount > 0) {
    process.exit(1);
  }
}

main();

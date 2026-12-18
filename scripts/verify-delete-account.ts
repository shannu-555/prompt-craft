import crypto from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { createSupabaseAdminClient } from "@/lib/db/admin";
import { deleteAccountData } from "@/lib/db/delete-account";
import { getUsageHashSecret, hashUsageValue } from "@/lib/usage";

loadEnvConfig(process.cwd(), false);

interface TableCounts {
  authUsers: number;
  profiles: number;
  templates: number;
  events: number;
  usage: number;
}

async function countAuthUsers(
  admin: ReturnType<typeof createSupabaseAdminClient>
): Promise<number> {
  let total = 0;
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Failed counting auth.users: ${error.message}`);
    }
    const batch = data?.users ?? [];
    total += batch.length;
    if (batch.length < perPage) {
      break;
    }
    page += 1;
  }

  return total;
}

async function getExactTableCount(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  table: "profiles" | "templates" | "events" | "usage"
): Promise<number> {
  const { count, error } = await admin
    .from(table)
    .select("*", { count: "exact", head: true });
  if (error || typeof count !== "number") {
    throw new Error(
      `Failed counting ${table}: ${error?.message ?? "unknown count"}`
    );
  }
  return count;
}

async function captureAllCounts(
  admin: ReturnType<typeof createSupabaseAdminClient>
): Promise<TableCounts> {
  const [authUsers, profiles, templates, events, usage] = await Promise.all([
    countAuthUsers(admin),
    getExactTableCount(admin, "profiles"),
    getExactTableCount(admin, "templates"),
    getExactTableCount(admin, "events"),
    getExactTableCount(admin, "usage"),
  ]);

  return { authUsers, profiles, templates, events, usage };
}

function getTodayIndiaDate(): string {
  const istNow = new Date(Date.now() + 330 * 60 * 1000);
  return istNow.toISOString().slice(0, 10);
}

async function main(): Promise<void> {
  const admin = createSupabaseAdminClient();
  const secret = getUsageHashSecret();

  let testUserId: string | null = null;
  let testUsageKey: string | null = null;
  let beforeCounts: TableCounts | null = null;

  try {
    beforeCounts = await captureAllCounts(admin);
    console.log("BEFORE_COUNTS", JSON.stringify(beforeCounts));

    // Create ONE throwaway test user on a non-routable example.invalid domain.
    const throwawayEmail = `promptcraft-deltest-${crypto.randomUUID()}@example.invalid`;
    const { data: createdUserData, error: createUserError } =
      await admin.auth.admin.createUser({
        email: throwawayEmail,
        email_confirm: true,
        user_metadata: { user_type: "student" },
      });

    if (createUserError || !createdUserData?.user?.id) {
      throw new Error(
        `Failed creating throwaway user: ${createUserError?.message ?? "missing id"}`
      );
    }

    testUserId = createdUserData.user.id;
    testUsageKey = hashUsageValue("u", testUserId, secret);
    const todayIst = getTodayIndiaDate();

    const { error: profileErr } = await admin.from("profiles").upsert(
      {
        id: testUserId,
        user_type: "student",
      },
      { onConflict: "id" }
    );
    if (profileErr) {
      throw new Error(`Failed inserting profile: ${profileErr.message}`);
    }

    const { error: templateErr } = await admin.from("templates").insert({
      user_id: testUserId,
      domain: "write-draft",
      variant: "quick",
      title: "Delete verification template",
      body: "Draft a brief note about [topic].",
      variables: [
        {
          name: "topic",
          hint: "Subject of the note",
          example: "project update",
        },
      ],
    });
    if (templateErr) {
      throw new Error(`Failed inserting template: ${templateErr.message}`);
    }

    const { error: eventErr } = await admin.from("events").insert({
      name: "copy",
      domain: "write-draft",
      variant: "quick",
      anonymous_session_id: "verify-delete-test",
      user_id: testUserId,
    });
    if (eventErr) {
      throw new Error(`Failed inserting event: ${eventErr.message}`);
    }

    const { error: usageErr } = await admin.from("usage").insert({
      usage_key: testUsageKey,
      usage_date: todayIst,
      generate_count: 1,
      test_count: 0,
    });
    if (usageErr) {
      throw new Error(`Failed inserting usage row: ${usageErr.message}`);
    }

    const duringCounts = await captureAllCounts(admin);
    console.log("DURING_COUNTS", JSON.stringify(duringCounts));

    const deltaMatches =
      duringCounts.authUsers === beforeCounts.authUsers + 1 &&
      duringCounts.profiles === beforeCounts.profiles + 1 &&
      duringCounts.templates === beforeCounts.templates + 1 &&
      duringCounts.events === beforeCounts.events + 1 &&
      duringCounts.usage === beforeCounts.usage + 1;

    if (!deltaMatches) {
      throw new Error(
        "Safety abort: inserted row delta did not equal exactly +1 per table."
      );
    }

    // Run the real app deletion workflow for ONLY this single testUserId.
    await deleteAccountData({
      userId: testUserId,
      usageSecret: secret,
    });

    // Verify 0 records remain for testUserId / testUsageKey.
    const [userLookup, profRows, tplRows, evtRows, usgRows] = await Promise.all([
      admin.auth.admin.getUserById(testUserId),
      admin.from("profiles").select("id", { count: "exact", head: true }).eq("id", testUserId),
      admin.from("templates").select("id", { count: "exact", head: true }).eq("user_id", testUserId),
      admin.from("events").select("id", { count: "exact", head: true }).eq("user_id", testUserId),
      admin.from("usage").select("id", { count: "exact", head: true }).in("usage_key", [testUsageKey, `fb:${testUsageKey}`]),
    ]);

    const userStillExists = Boolean(userLookup.data?.user);
    const remainingForTestUser = {
      authUser: userStillExists ? 1 : 0,
      profiles: profRows.count ?? -1,
      templates: tplRows.count ?? -1,
      events: evtRows.count ?? -1,
      usage: usgRows.count ?? -1,
    };
    console.log(
      "TARGET_REMAINING_COUNTS",
      JSON.stringify(remainingForTestUser)
    );

    const anyLeft =
      remainingForTestUser.authUser !== 0 ||
      remainingForTestUser.profiles !== 0 ||
      remainingForTestUser.templates !== 0 ||
      remainingForTestUser.events !== 0 ||
      remainingForTestUser.usage !== 0;

    if (anyLeft) {
      throw new Error("FAIL: test user records remained after deleteAccountData.");
    }

    // Mark cleaned so finally does not repeat.
    testUserId = null;
    testUsageKey = null;

    const afterCounts = await captureAllCounts(admin);
    console.log("AFTER_COUNTS", JSON.stringify(afterCounts));

    const allRestored =
      afterCounts.authUsers === beforeCounts.authUsers &&
      afterCounts.profiles === beforeCounts.profiles &&
      afterCounts.templates === beforeCounts.templates &&
      afterCounts.events === beforeCounts.events &&
      afterCounts.usage === beforeCounts.usage;

    console.log("ALL_COUNTS_MATCH_BEFORE:", allRestored ? "PASS" : "FAIL");
    if (!allRestored) {
      process.exitCode = 1;
    }
  } catch (err) {
    console.error("VERIFICATION_STATUS: FAIL");
    console.error(err instanceof Error ? err.message : "Unknown failure");
    process.exitCode = 1;
  } finally {
    // Cleanup guard scoped strictly to the single testUserId / testUsageKey created above.
    if (testUsageKey) {
      await admin
        .from("usage")
        .delete()
        .in("usage_key", [testUsageKey, `fb:${testUsageKey}`]);
    }
    if (testUserId) {
      await admin.from("events").delete().eq("user_id", testUserId);
      await admin.auth.admin.deleteUser(testUserId);
    }

    if (beforeCounts && (testUserId || testUsageKey)) {
      const cleanupAfterCounts = await captureAllCounts(admin);
      console.log("CLEANUP_AFTER_COUNTS", JSON.stringify(cleanupAfterCounts));
      const restored =
        cleanupAfterCounts.authUsers === beforeCounts.authUsers &&
        cleanupAfterCounts.profiles === beforeCounts.profiles &&
        cleanupAfterCounts.templates === beforeCounts.templates &&
        cleanupAfterCounts.events === beforeCounts.events &&
        cleanupAfterCounts.usage === beforeCounts.usage;
      console.log("CLEANUP_COUNTS_MATCH_BEFORE:", restored ? "PASS" : "FAIL");
    }
  }
}

main().catch(() => {
  console.error("VERIFICATION_STATUS: FAIL");
  process.exit(1);
});

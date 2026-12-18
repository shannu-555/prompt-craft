import "server-only";

import { createSupabaseAdminClient } from "./admin";
import { getUsageHashSecret, hashUsageValue } from "../usage";

export type DeleteAccountStep = "usage" | "events" | "auth";

export class AccountDeletionError extends Error {
  readonly step: DeleteAccountStep;

  constructor(step: DeleteAccountStep, message: string) {
    super(message);
    this.name = "AccountDeletionError";
    this.step = step;
  }
}

export interface DeleteAccountAdminClient {
  from: (table: string) => {
    delete: () => {
      in: (
        column: string,
        values: string[]
      ) => Promise<{ error: { message?: string } | null }>;
      eq: (
        column: string,
        value: string
      ) => Promise<{ error: { message?: string } | null }>;
    };
  };
  auth: {
    admin: {
      deleteUser: (
        id: string
      ) => Promise<{ error: { message?: string } | null }>;
    };
  };
}

/**
 * Deletes user-linked records in a safe, retryable order:
 * 1. Hashed `usage` rows (user quota + user feedback quota)
 * 2. `events` rows referencing `user_id`
 * 3. Auth user via admin API (cascades `profiles` and `templates`)
 *
 * Deleting the auth user last keeps the user's session intact so they can
 * safely retry if an earlier cleanup step fails.
 */
export async function deleteAccountData(params: {
  userId: string;
  usageSecret?: string;
  adminClient?: DeleteAccountAdminClient;
}): Promise<void> {
  const secret = params.usageSecret ?? getUsageHashSecret();
  const admin =
    params.adminClient ??
    (createSupabaseAdminClient() as unknown as DeleteAccountAdminClient);

  const hashedUserKey = hashUsageValue("u", params.userId, secret);
  const hashedFeedbackKey = `fb:${hashedUserKey}`;

  // Step 1: Delete hashed usage rows (idempotent if retried).
  const { error: usageError } = await admin
    .from("usage")
    .delete()
    .in("usage_key", [hashedUserKey, hashedFeedbackKey]);

  if (usageError) {
    throw new AccountDeletionError(
      "usage",
      "Could not remove usage records. Your account was not deleted—please try again."
    );
  }

  // Step 2: Delete anonymous analytics events linked to this user id (idempotent).
  const { error: eventsError } = await admin
    .from("events")
    .delete()
    .eq("user_id", params.userId);

  if (eventsError) {
    throw new AccountDeletionError(
      "events",
      "Could not remove activity records. Your account was not deleted—please try again."
    );
  }

  // Step 3: Delete the auth user last, which cascades profiles and templates.
  const { error: authError } = await admin.auth.admin.deleteUser(params.userId);

  if (authError) {
    throw new AccountDeletionError(
      "auth",
      "Could not remove your sign-in account right now. Please try again."
    );
  }
}

"use client";

import { useEffect, useRef, useState } from "react";
import { sanitizeRedirectPath } from "@/lib/auth/redirect";
import {
  createSupabaseBrowserClient,
  hasSupabaseBrowserEnv,
} from "@/lib/db/client";
import type { UserType } from "@/lib/domains";

interface UseBrowserAuthOptions {
  onSignedOut?: () => void;
  onUserChanged?: (nextUserId: string | null) => void;
}

export function useBrowserAuth(options: UseBrowserAuthOptions = {}) {
  const [authReady, setAuthReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const wasSignedInRef = useRef(false);
  const lastUserIdRef = useRef<string | null>(null);
  const onSignedOutRef = useRef(options.onSignedOut);
  const onUserChangedRef = useRef(options.onUserChanged);

  useEffect(() => {
    onSignedOutRef.current = options.onSignedOut;
    onUserChangedRef.current = options.onUserChanged;
  }, [options.onSignedOut, options.onUserChanged]);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const hasAuthError = searchParams.has("auth_error");
    let unsubscribeAuth: (() => void) | null = null;

    async function initAuth() {
      if (hasAuthError) {
        setAuthNotice(
          "Could not finish Google sign-in. You can keep using Prompt Craft as a guest or try again."
        );
      }

      if (!hasSupabaseBrowserEnv()) {
        setAuthReady(true);
        return;
      }

      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        const initialUserId = user?.id ?? null;
        wasSignedInRef.current = Boolean(initialUserId);
        lastUserIdRef.current = initialUserId;
        setUserId(initialUserId);
        setAuthReady(true);

        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange((event, session) => {
          const nextUserId = session?.user?.id ?? null;
          const nextSignedIn = Boolean(nextUserId);

          if (event === "SIGNED_OUT" && wasSignedInRef.current) {
            onSignedOutRef.current?.();
          } else if (lastUserIdRef.current !== nextUserId) {
            onUserChangedRef.current?.(nextUserId);
          }

          wasSignedInRef.current = nextSignedIn;
          lastUserIdRef.current = nextUserId;
          setUserId(nextUserId);
        });

        unsubscribeAuth = () => subscription.unsubscribe();
      } catch {
        setAuthReady(true);
      }
    }

    void initAuth();

    return () => {
      if (unsubscribeAuth) {
        unsubscribeAuth();
      }
    };
  }, []);

  async function signInWithGoogle(params?: {
    nextPath?: string;
    userType?: UserType;
  }): Promise<void> {
    setAuthNotice(null);
    if (!hasSupabaseBrowserEnv()) {
      setAuthNotice(
        "Google sign-in is not configured in this environment yet."
      );
      return;
    }

    setAuthBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const rawNext =
        params?.nextPath ??
        `${window.location.pathname}${window.location.search}`;
      const nextPath = sanitizeRedirectPath(rawNext);
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("next", nextPath);
      if (params?.userType) {
        callbackUrl.searchParams.set("user_type", params.userType);
      }

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl.toString(),
          scopes: "email profile",
        },
      });

      if (error) {
        setAuthNotice("Could not start Google sign-in. Please try again.");
        setAuthBusy(false);
      }
    } catch {
      setAuthNotice("Could not start Google sign-in. Please try again.");
      setAuthBusy(false);
    }
  }

  async function signOut(afterSignOut?: () => void): Promise<void> {
    setAuthNotice(null);

    if (!hasSupabaseBrowserEnv()) {
      wasSignedInRef.current = false;
      lastUserIdRef.current = null;
      setUserId(null);
      afterSignOut?.();
      return;
    }

    setAuthBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
      wasSignedInRef.current = false;
      lastUserIdRef.current = null;
      setUserId(null);
      afterSignOut?.();
    } catch {
      setAuthNotice("Could not sign out right now. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  return {
    authReady,
    isSignedIn: Boolean(userId),
    userId,
    authBusy,
    authNotice,
    setAuthNotice,
    clearAuthNotice: () => setAuthNotice(null),
    signInWithGoogle,
    signOut,
  };
}

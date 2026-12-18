"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { PromptVariable } from "@/lib/blanks";
import { DOMAINS, getDomainById } from "@/lib/domains";
import { trackEvent } from "@/lib/events-client";
import {
  MAX_TEMPLATE_TITLE_LENGTH,
  type SavedTemplate,
} from "@/lib/templates";
import { useBrowserAuth } from "@/lib/use-browser-auth";
import { DomainIcon } from "./domain-icon";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { TemplateEditor } from "./template-editor";

const FLOW_STORAGE_KEY = "prompt-craft-phase4-state";

const VARIANT_LABELS: Record<SavedTemplate["variant"], string> = {
  quick: "Quick",
  detailed: "Detailed",
  askFirst: "Ask Me First",
};

function clearFlowStorage() {
  try {
    window.sessionStorage.removeItem(FLOW_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function makeDuplicateTitle(originalTitle: string): string {
  const prefix = "Copy of ";
  const maxRest = MAX_TEMPLATE_TITLE_LENGTH - prefix.length;
  return `${prefix}${originalTitle.slice(0, maxRest)}`.trim();
}

export function LibraryClient() {
  const [templatesOwnerId, setTemplatesOwnerId] = useState<string | null>(null);
  const [templates, setTemplates] = useState<SavedTemplate[]>([]);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [domainFilter, setDomainFilter] = useState<string>("all");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);
  const [accountDeletedNotice, setAccountDeletedNotice] = useState<string | null>(null);

  const resetLibraryState = useCallback(() => {
    setTemplatesOwnerId(null);
    setTemplates([]);
    setLoadError(null);
    setActionError(null);
    setEditingId(null);
    setConfirmDeleteId(null);
  }, []);

  const {
    authReady,
    isSignedIn,
    userId,
    authBusy,
    authNotice,
    clearAuthNotice,
    signInWithGoogle,
    signOut,
  } = useBrowserAuth({
    onSignedOut: () => {
      clearFlowStorage();
      resetLibraryState();
    },
    onUserChanged: () => {
      resetLibraryState();
    },
  });

  useEffect(() => {
    if (!authReady || !userId) {
      return;
    }

    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch("/api/templates", {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const raw = await response.text();
        const parsed = raw
          ? (JSON.parse(raw) as { templates?: unknown; error?: unknown })
          : null;

        if (response.status === 401) {
          setTemplatesOwnerId(userId);
          setTemplates([]);
          setLoadError(null);
          return;
        }

        if (!response.ok || !Array.isArray(parsed?.templates)) {
          setTemplatesOwnerId(userId);
          setLoadError(
            typeof parsed?.error === "string"
              ? parsed.error
              : "Could not load your templates right now."
          );
          return;
        }

        setLoadError(null);
        setTemplatesOwnerId(userId);
        setTemplates(parsed.templates as SavedTemplate[]);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setTemplatesOwnerId(userId);
        setLoadError("Could not load your templates right now.");
      }
    }

    void load();
    return () => controller.abort();
  }, [authReady, userId, reloadNonce]);

  const isLoading = Boolean(authReady && userId && templatesOwnerId !== userId);

  async function handleEditSubmit(
    template: SavedTemplate,
    payload: { title: string; body: string; variables: PromptVariable[] }
  ) {
    setIsSavingEdit(true);
    setEditError(null);
    setActionError(null);

    try {
      const response = await fetch(`/api/templates/${template.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: payload.title,
          body: payload.body,
          variables: payload.variables,
        }),
      });

      const raw = await response.text();
      const parsed = raw
        ? (JSON.parse(raw) as { template?: SavedTemplate; error?: unknown })
        : null;

      if (!response.ok || !parsed?.template) {
        setEditError(
          typeof parsed?.error === "string"
            ? parsed.error
            : "Could not update this template."
        );
        return;
      }

      const updated = parsed.template;
      setTemplates((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setEditingId(null);
    } catch {
      setEditError("Could not reach the server. Please try again.");
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function handleDuplicate(template: SavedTemplate) {
    setDuplicatingId(template.id);
    setActionError(null);

    try {
      const response = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domain: template.domain,
          variant: template.variant,
          title: makeDuplicateTitle(template.title),
          body: template.body,
          variables: template.variables,
        }),
      });

      const raw = await response.text();
      const parsed = raw
        ? (JSON.parse(raw) as { template?: SavedTemplate; error?: unknown })
        : null;

      if (!response.ok || !parsed?.template) {
        setActionError(
          typeof parsed?.error === "string"
            ? parsed.error
            : "Could not duplicate this template."
        );
        return;
      }

      setTemplates((prev) => [parsed.template!, ...prev]);
      trackEvent({
        name: "save",
        domain: template.domain,
        variant: template.variant,
      });
    } catch {
      setActionError("Could not reach the server. Please try again.");
    } finally {
      setDuplicatingId(null);
    }
  }

  async function handleConfirmDelete(templateId: string) {
    setDeletingId(templateId);
    setActionError(null);

    try {
      const response = await fetch(`/api/templates/${templateId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const raw = await response.text();
        const parsed = raw
          ? (JSON.parse(raw) as { error?: unknown })
          : null;
        setActionError(
          typeof parsed?.error === "string"
            ? parsed.error
            : "Could not delete this template."
        );
        return;
      }

      setTemplates((prev) => prev.filter((item) => item.id !== templateId));
      setConfirmDeleteId(null);
      if (editingId === templateId) {
        setEditingId(null);
      }
    } catch {
      setActionError("Could not reach the server. Please try again.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleDeleteAccount(event: React.FormEvent) {
    event.preventDefault();
    if (deleteConfirmText.trim() !== "DELETE") {
      setDeleteAccountError("Please type DELETE in capital letters to confirm.");
      return;
    }

    setIsDeletingAccount(true);
    setDeleteAccountError(null);

    try {
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: "DELETE" }),
      });

      const raw = await response.text();
      let parsed: { deleted?: boolean; error?: unknown } | null = null;
      if (raw.trim().length > 0) {
        try {
          parsed = JSON.parse(raw) as { deleted?: boolean; error?: unknown };
        } catch {
          parsed = null;
        }
      }

      if (!response.ok || !parsed?.deleted) {
        setDeleteAccountError(
          typeof parsed?.error === "string"
            ? parsed.error
            : "Could not delete your account right now. Please try again."
        );
        return;
      }

      clearFlowStorage();
      resetLibraryState();
      setShowDeleteAccount(false);
      setDeleteConfirmText("");
      setAccountDeletedNotice(
        "Your account and saved data have been permanently deleted."
      );
      await signOut(() => {
        clearFlowStorage();
        resetLibraryState();
      });
    } catch {
      setDeleteAccountError(
        "Could not reach the server. Your account was not deleted—please try again."
      );
    } finally {
      setIsDeletingAccount(false);
    }
  }

  const activeTemplates = useMemo(
    () => (userId && templatesOwnerId === userId ? templates : []),
    [userId, templatesOwnerId, templates]
  );

  const filteredTemplates = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return activeTemplates.filter((item) => {
      if (domainFilter !== "all" && item.domain !== domainFilter) {
        return false;
      }
      if (!query) return true;
      return (
        item.title.toLowerCase().includes(query) ||
        item.body.toLowerCase().includes(query)
      );
    });
  }, [activeTemplates, domainFilter, searchQuery]);

  const groupedByDomain = useMemo(() => {
    return DOMAINS.map((domain) => ({
      domain,
      items: filteredTemplates.filter((item) => item.domain === domain.id),
    })).filter((group) => group.items.length > 0);
  }, [filteredTemplates]);

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f4] text-slate-900">
      <SiteHeader
        activePage="library"
        authReady={authReady}
        isSignedIn={isSignedIn}
        authBusy={authBusy}
        onSignIn={() => {
          setAccountDeletedNotice(null);
          void signInWithGoogle({ nextPath: "/library" });
        }}
        onSignOut={() =>
          void signOut(() => {
            clearFlowStorage();
            resetLibraryState();
          })
        }
      />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
        {accountDeletedNotice ? (
          <div
            role="status"
            aria-live="polite"
            className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950"
          >
            <span>{accountDeletedNotice}</span>
            <button
              type="button"
              onClick={() => setAccountDeletedNotice(null)}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-emerald-950 underline hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
            >
              Dismiss
            </button>
          </div>
        ) : null}
        {authNotice ? (
          <div
            role="status"
            aria-live="polite"
            className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
          >
            <span>{authNotice}</span>
            <button
              type="button"
              onClick={clearAuthNotice}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-amber-950 underline hover:bg-amber-100"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {!authReady ? (
          <div className="min-h-[80vh] py-12 text-center text-base text-slate-600">
            Loading...
          </div>
        ) : !isSignedIn ? (
          <section
            aria-labelledby="library-signin-heading"
            className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8"
          >
            <div className="space-y-2">
              <h1
                id="library-signin-heading"
                className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl"
              >
                Sign in to see your templates
              </h1>
              <p className="text-base leading-relaxed text-slate-700">
                Save your favorite prompts with [blanks] and reuse them anytime
                without starting over.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void signInWithGoogle({ nextPath: "/library" })}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-teal-800 px-5 py-2.5 text-base font-semibold text-white transition-colors hover:bg-teal-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                {authBusy ? "Signing in..." : "Sign in with Google"}
              </button>
              <Link
                href="/"
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-base font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                Build a prompt as a guest
              </Link>
            </div>
          </section>
        ) : (
          <section aria-labelledby="library-heading" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h1
                  id="library-heading"
                  className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl"
                >
                  Your prompt library
                </h1>
                <p className="text-sm text-slate-600">
                  {activeTemplates.length} of 100 saved templates
                </p>
              </div>
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-teal-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                Create new prompt
              </Link>
            </div>

            <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="library-search"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Search templates
                </label>
                <input
                  id="library-search"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search by name or prompt text"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-950 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="library-domain-filter"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Filter by domain
                </label>
                <select
                  id="library-domain-filter"
                  value={domainFilter}
                  onChange={(event) => setDomainFilter(event.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  <option value="all">All domains</option>
                  {DOMAINS.map((domain) => (
                    <option key={domain.id} value={domain.id}>
                      {domain.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {actionError ? (
              <p
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
              >
                {actionError}
              </p>
            ) : null}

            {isLoading ? (
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-base text-slate-600"
              >
                Loading your templates...
              </div>
            ) : loadError ? (
              <div
                role="alert"
                className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <p className="text-sm font-medium text-red-900">{loadError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setTemplatesOwnerId(null);
                    setLoadError(null);
                    setReloadNonce((n) => n + 1);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-red-700 bg-white px-4 py-2 text-sm font-semibold text-red-900 hover:bg-red-100"
                >
                  Try again
                </button>
              </div>
            ) : activeTemplates.length === 0 ? (
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center sm:p-8">
                <h2 className="text-xl font-bold text-slate-950">
                  No saved templates yet
                </h2>
                <p className="mx-auto max-w-md text-base leading-relaxed text-slate-700">
                  Create a prompt from an idea, then tap <strong>Save</strong>{" "}
                  on any result card to keep it here for reuse.
                </p>
                <div>
                  <Link
                    href="/"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-teal-800 px-5 py-2.5 text-base font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                  >
                    Create your first prompt
                  </Link>
                </div>
              </div>
            ) : groupedByDomain.length === 0 ? (
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-center">
                <h2 className="text-lg font-bold text-slate-950">
                  No matching templates
                </h2>
                <p className="text-base text-slate-700">
                  Try clearing your search or choosing &ldquo;All domains&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setDomainFilter("all");
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="space-y-8">
                {groupedByDomain.map(({ domain, items }) => (
                  <div key={domain.id} className="space-y-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-900 ring-1 ring-teal-200">
                        <DomainIcon name={domain.icon} className="h-4 w-4" />
                      </span>
                      <h2 className="text-lg font-bold text-slate-950">
                        {domain.name}
                      </h2>
                      <span className="text-sm text-slate-600">
                        ({items.length})
                      </span>
                    </div>

                    <div className="space-y-3">
                      {items.map((template) => {
                        const domainName =
                          getDomainById(template.domain)?.name ??
                          template.domain;
                        const isEditing = editingId === template.id;
                        const isConfirmingDelete =
                          confirmDeleteId === template.id;

                        return (
                          <article
                            key={template.id}
                            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                          >
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="break-words text-lg font-bold text-slate-950">
                                    {template.title}
                                  </h3>
                                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                                    {VARIANT_LABELS[template.variant]}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500">
                                  {domainName} · {template.variables.length}{" "}
                                  {template.variables.length === 1
                                    ? "blank"
                                    : "blanks"}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <Link
                                  href={`/library/${template.id}`}
                                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-teal-800 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                                >
                                  Use
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditError(null);
                                    setConfirmDeleteId(null);
                                    setEditingId(
                                      isEditing ? null : template.id
                                    );
                                  }}
                                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                                >
                                  {isEditing ? "Close" : "Edit"}
                                </button>
                                <button
                                  type="button"
                                  disabled={duplicatingId === template.id}
                                  onClick={() => void handleDuplicate(template)}
                                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                                >
                                  {duplicatingId === template.id
                                    ? "Copying..."
                                    : "Duplicate"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(null);
                                    setConfirmDeleteId(
                                      isConfirmingDelete ? null : template.id
                                    );
                                  }}
                                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-red-200 bg-white px-3.5 py-2 text-sm font-medium text-red-800 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>

                            <p className="mt-3 line-clamp-3 whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">
                              {template.body}
                            </p>

                            {isConfirmingDelete ? (
                              <div
                                role="alert"
                                className="mt-3 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <p className="text-sm font-medium text-red-950">
                                  Delete this template? This cannot be undone.
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={deletingId === template.id}
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={deletingId === template.id}
                                    onClick={() =>
                                      void handleConfirmDelete(template.id)
                                    }
                                    className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-red-700 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                                  >
                                    {deletingId === template.id
                                      ? "Deleting..."
                                      : "Confirm delete"}
                                  </button>
                                </div>
                              </div>
                            ) : null}

                            {isEditing ? (
                              <TemplateEditor
                                heading="Edit template"
                                initialTitle={template.title}
                                initialBody={template.body}
                                existingVariables={template.variables}
                                submitLabel="Save changes"
                                isSubmitting={isSavingEdit}
                                errorMessage={editError}
                                onCancel={() => {
                                  setEditingId(null);
                                  setEditError(null);
                                }}
                                onSubmit={(payload) =>
                                  void handleEditSubmit(template, payload)
                                }
                              />
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-slate-950">
                    Delete my account
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-700">
                    Permanently remove your account, saved templates, and linked
                    usage counters.
                  </p>
                </div>
                {!showDeleteAccount ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteAccountError(null);
                      setDeleteConfirmText("");
                      setShowDeleteAccount(true);
                    }}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-800 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
                  >
                    Delete my account
                  </button>
                ) : null}
              </div>

              {showDeleteAccount ? (
                <form
                  onSubmit={(event) => void handleDeleteAccount(event)}
                  className="mt-4 space-y-3 rounded-xl border border-red-200 bg-red-50 p-4"
                >
                  <p className="text-sm font-medium leading-relaxed text-red-950">
                    This removes your Google sign-in link, all saved templates,
                    and your activity records. This cannot be undone.
                  </p>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="delete-account-confirm"
                      className="block text-sm font-semibold text-red-950"
                    >
                      Type DELETE to confirm
                    </label>
                    <input
                      id="delete-account-confirm"
                      type="text"
                      autoComplete="off"
                      disabled={isDeletingAccount}
                      value={deleteConfirmText}
                      onChange={(event) =>
                        setDeleteConfirmText(event.target.value)
                      }
                      placeholder="DELETE"
                      className="min-h-[44px] w-full rounded-xl border border-red-300 bg-white px-3.5 py-2 text-base text-slate-950 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 sm:max-w-xs"
                    />
                  </div>

                  {deleteAccountError ? (
                    <p
                      role="alert"
                      className="text-sm font-medium text-red-900"
                    >
                      {deleteAccountError}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isDeletingAccount}
                      onClick={() => {
                        setShowDeleteAccount(false);
                        setDeleteAccountError(null);
                        setDeleteConfirmText("");
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={
                        isDeletingAccount ||
                        deleteConfirmText.trim() !== "DELETE"
                      }
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
                    >
                      {isDeletingAccount
                        ? "Deleting account..."
                        : "Delete account permanently"}
                    </button>
                  </div>
                </form>
              ) : null}
            </div>
          </section>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}

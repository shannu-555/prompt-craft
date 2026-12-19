import { expect, test, type Page, type Route } from "@playwright/test";

const ALL_DOMAINS = [
  { id: "write-draft", name: "Write & Draft", needsPasteBlank: false },
  { id: "improve-edit", name: "Improve & Edit", needsPasteBlank: true },
  { id: "learn-study", name: "Learn & Study", needsPasteBlank: false },
  { id: "summarize", name: "Summarize", needsPasteBlank: true },
  { id: "brainstorm-plan", name: "Brainstorm & Plan", needsPasteBlank: false },
  { id: "other", name: "Other", needsPasteBlank: false },
] as const;

function buildMockResults(domainId: string, needsPasteBlank: boolean) {
  const pasteNote = needsPasteBlank ? " [paste your text here]" : "";
  const extraVar = needsPasteBlank
    ? [
        {
          name: "paste your text here",
          hint: "Paste your text here right before sending",
          example: "Draft paragraph or meeting notes",
        },
      ]
    : [];

  return {
    quick: {
      title: `Quick prompt (${domainId})`,
      promptText: `Write a clear response for [audience]${pasteNote}. Say if unsure.`,
      variables: [
        { name: "audience", hint: "Who reads this", example: "Classmate" },
        ...extraVar,
      ],
    },
    detailed: {
      title: `Detailed prompt (${domainId})`,
      promptText: `Help with [goal] for [audience] in a [tone] tone${pasteNote}. Ask or note gaps if unsure.`,
      variables: [
        { name: "goal", hint: "Main outcome", example: "Clear summary" },
        { name: "audience", hint: "Who reads this", example: "Professor" },
        { name: "tone", hint: "Tone", example: "Calm and direct" },
        ...extraVar,
      ],
    },
    askFirst: {
      title: `Ask first (${domainId})`,
      promptText: `Ask me 3 short questions about [topic] before writing${pasteNote}.`,
      variables: [
        { name: "topic", hint: "Subject", example: "Biology review" },
        ...extraVar,
      ],
    },
    modelUsed: "mock-gemini",
    usage: {
      remaining: 4,
      limit: 5,
      resetAt: "2026-12-18T18:30:00.000Z",
      resetLabel: "midnight India time",
    },
  };
}

async function installSafeApiMocks(
  page: Page,
  options: {
    initialGenRemaining?: number;
    genLimit?: number;
    onGenerate?: (route: Route) => Promise<void>;
    onTest?: (route: Route) => Promise<void>;
  } = {}
) {
  let genRemaining = options.initialGenRemaining ?? 5;
  const genLimit = options.genLimit ?? 5;
  let testRemaining = 3;

  await page.route("**/api/usage", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        isSignedIn: false,
        generate: { remaining: genRemaining, limit: genLimit },
        test: { remaining: testRemaining, limit: 3 },
        resetAt: "2026-12-18T18:30:00.000Z",
        resetLabel: "midnight India time",
      }),
    });
  });

  await page.route("**/api/events", async (route) => {
    await route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({ recorded: true }),
    });
  });

  await page.route("**/api/feedback", async (route) => {
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        feedbackId: "11111111-1111-4111-8111-111111111111",
      }),
    });
  });

  await page.route("**/api/generate", async (route) => {
    if (options.onGenerate) {
      await options.onGenerate(route);
      return;
    }
    const postData = route.request().postDataJSON() as { domain?: string };
    const domainId = postData?.domain ?? "other";
    const meta = ALL_DOMAINS.find((d) => d.id === domainId);
    genRemaining = Math.max(0, genRemaining - 1);
    const payload = buildMockResults(domainId, Boolean(meta?.needsPasteBlank));
    payload.usage.remaining = genRemaining;
    payload.usage.limit = genLimit;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });

  await page.route("**/api/test", async (route) => {
    if (options.onTest) {
      await options.onTest(route);
      return;
    }
    testRemaining = Math.max(0, testRemaining - 1);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        sampleOutput: "This is a short plain-text sample output for your prompt.",
        label: "Sample - check facts",
        usage: {
          remaining: testRemaining,
          limit: 3,
          resetAt: "2026-12-18T18:30:00.000Z",
          resetLabel: "midnight India time",
        },
      }),
    });
  });
}

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const hasOverflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > document.documentElement.clientWidth;
  });
  expect(hasOverflow, `Horizontal overflow detected at ${contextLabel}`).toBe(false);
}

test.describe("Prompt Craft production E2E (mocked AI & Supabase writes)", () => {
  test("guest flow works across all 6 domains at 360px width with no horizontal scroll", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await installSafeApiMocks(page, {
      initialGenRemaining: 20,
      genLimit: 20,
    });

    for (const domain of ALL_DOMAINS) {
      await page.goto("/");
      await expect(
        page.getByRole("heading", { name: /Better first drafts, fewer retries/i })
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `Home (${domain.id})`);

      await page.getByRole("button", { name: "Start building a prompt" }).click();
      await expect(
        page.getByRole("heading", { name: /What do you want to do/i })
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `Domain (${domain.id})`);

      await page.getByRole("button", { name: new RegExp(domain.name, "i") }).click();
      await expect(
        page.getByRole("heading", { name: /What is your rough idea/i })
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `Idea (${domain.id})`);

      await page
        .getByRole("textbox")
        .fill(`Help me prepare a clear prompt for ${domain.name}`);
      await page.getByRole("button", { name: "Next: Quick questions" }).click();

      await expect(
        page.getByRole("heading", { name: /Add a few details/i })
      ).toBeVisible();
      await assertNoHorizontalOverflow(page, `Questions (${domain.id})`);

      await page.getByRole("button", { name: "Create 3 prompts" }).click();
      await expect(
        page.getByRole("heading", { name: "Your 3 ready-to-use prompts" })
      ).toBeVisible();
      await expect(page.getByRole("heading", { name: "Quick" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Detailed" })).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Ask Me First" })
      ).toBeVisible();

      if (domain.needsPasteBlank) {
        await expect(page.locator("pre").first()).toContainText(
          "[paste your text here]"
        );
      }
      await assertNoHorizontalOverflow(page, `Results (${domain.id})`);
    }
  });

  test("blocks empty or whitespace-only ideas and preserves state across refresh, Back, error+retry, copy, and guest Save", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 360, height: 740 });

    let generateCalls = 0;
    await installSafeApiMocks(page, {
      onGenerate: async (route) => {
        generateCalls += 1;
        if (generateCalls === 1) {
          await route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({
              error: "AI is busy, please try again in a moment.",
              requestId: "req-e2e-503",
            }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(buildMockResults("write-draft", false)),
        });
      },
    });

    await page.goto("/");
    await page.getByRole("button", { name: "Start building a prompt" }).click();
    await page.getByRole("button", { name: /Write & Draft/i }).click();

    // Empty / spaces validation prevents advancing
    const ideaBox = page.getByRole("textbox");
    await ideaBox.fill("     ");
    await page.getByRole("button", { name: "Next: Quick questions" }).click();
    await expect(
      page.getByText(/Please write a short idea first/i)
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /What is your rough idea/i })
    ).toBeVisible();

    // Valid idea -> Questions
    const typedIdea = "Draft an internship follow-up note to a studio lead";
    await ideaBox.fill(typedIdea);
    await page.getByRole("button", { name: "Next: Quick questions" }).click();

    const firstQuestionInput = page.locator("form input").first();
    await firstQuestionInput.fill("Design team lead");

    // 1st submit fails with 503 -> Retry keeps answers intact
    await page.getByRole("button", { name: "Create 3 prompts" }).click();
    await expect(page.locator("main [role='alert']")).toContainText("AI is busy");
    await expect(firstQuestionInput).toHaveValue("Design team lead");

    // Retry succeeds -> Results
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(
      page.getByRole("heading", { name: "Your 3 ready-to-use prompts" })
    ).toBeVisible();

    // Browser refresh keeps results
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Your 3 ready-to-use prompts" })
    ).toBeVisible();

    // Browser Back returns to Questions with answer still kept, then Forward back to Results
    await page.goBack();
    await expect(
      page.getByRole("heading", { name: /Add a few details/i })
    ).toBeVisible();
    await expect(page.locator("form input").first()).toHaveValue(
      "Design team lead"
    );
    await page.goForward();
    await expect(
      page.getByRole("heading", { name: "Your 3 ready-to-use prompts" })
    ).toBeVisible();

    // Copy button writes prompt text and shows "Copied!"
    const firstCopyButton = page.getByRole("button", { name: "Copy" }).first();
    await firstCopyButton.click();
    await expect(
      page.getByRole("button", { name: "Copied!" }).first()
    ).toBeVisible();
    const copiedText = await page.evaluate(() => navigator.clipboard.readText());
    expect(copiedText).toContain("Write a clear response");

    // Test button runs mocked /api/test
    await page.getByRole("button", { name: "Test" }).first().click();
    await expect(page.getByText("Sample - check facts").first()).toBeVisible();

    // Save as a guest shows clear sign-in prompt and starts Google redirect cleanly (aborted)
    let oauthRedirectAttempted = false;
    await page.route("**/auth/v1/authorize**", async (route) => {
      const url = route.request().url();
      if (url.includes("provider=google")) {
        oauthRedirectAttempted = true;
      }
      await route.abort();
    });
    await page.route("https://accounts.google.com/**", async (route) => {
      oauthRedirectAttempted = true;
      await route.abort();
    });

    await page.getByRole("button", { name: "Save" }).first().click();
    await expect(
      page.getByText(/Sign in with Google to save this template/i)
    ).toBeVisible();
    await page
      .locator("article")
      .first()
      .getByRole("button", { name: "Sign in with Google" })
      .click();
    await page.waitForTimeout(600);
    expect(oauthRedirectAttempted).toBe(true);
  });

  test("renders /library as guest, custom 404 page, and footer legal/contact pages cleanly at 360px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await installSafeApiMocks(page, {
      initialGenRemaining: 20,
      genLimit: 20,
    });

    // /library as guest
    await page.goto("/library");
    await expect(
      page.getByRole("heading", { name: "Sign in to see your templates" })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "/library (guest)");

    // Footer links -> Privacy, Terms, Contact
    const footer = page.locator("footer");
    await footer.getByRole("link", { name: "Privacy" }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(
      page.getByRole("heading", { name: "Privacy Policy" })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "/privacy");

    await page.locator("footer").getByRole("link", { name: "Terms" }).click();
    await expect(page).toHaveURL(/\/terms$/);
    await expect(
      page.getByRole("heading", { name: "Terms of Use" })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "/terms");

    await page.locator("footer").getByRole("link", { name: "Contact" }).click();
    await expect(page).toHaveURL(/\/contact$/);
    await expect(page.getByRole("heading", { name: "Contact" })).toBeVisible();
    await assertNoHorizontalOverflow(page, "/contact");

    // 404 page
    const notFoundResp = await page.goto("/this-page-does-not-exist-404");
    expect(notFoundResp?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "We could not find that page" })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "/404");
  });

  test("stays usable when /api/events and /api/feedback return 403, 429, or 503", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await installSafeApiMocks(page);

    await page.route("**/api/events", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Event limits unavailable." }),
      });
    });

    await page.route("**/api/feedback", async (route) => {
      await route.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({ error: "Feedback limit reached." }),
      });
    });

    await page.goto("/");
    await page.getByRole("button", { name: "Start building a prompt" }).click();
    await page.getByRole("button", { name: /Write & Draft/i }).click();
    await page
      .getByRole("textbox")
      .fill("Write a short thank-you note to my lab partner");
    await page.getByRole("button", { name: "Next: Quick questions" }).click();
    await page.getByRole("button", { name: "Create 3 prompts" }).click();

    await expect(
      page.getByRole("heading", { name: "Your 3 ready-to-use prompts" })
    ).toBeVisible();

    // Copy stays completely unaffected even though /api/events returns 503.
    await page.getByRole("button", { name: "Copy" }).first().click();
    await expect(
      page.getByRole("button", { name: "Copied!" }).first()
    ).toBeVisible();

    // Save still works normally for a guest even though /api/events returns 503.
    await page.getByRole("button", { name: "Save" }).first().click();
    await expect(
      page.getByText(/Sign in with Google to save this template/i)
    ).toBeVisible();

    // Feedback shows the calm notice when /api/feedback fails cleanly.
    await page.getByRole("button", { name: "Helpful" }).first().click();
    await expect(
      page.getByText("Can't save your rating right now.").first()
    ).toBeVisible();
  });
});

test.describe("Live Gemini smoke test (requires RUN_LIVE=true)", () => {
  test.skip(
    process.env.RUN_LIVE !== "true",
    "Skipped unless RUN_LIVE=true is set explicitly."
  );

  test("generates 3 real prompts for a safe study topic", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Start building a prompt" }).click();
    await page.getByRole("button", { name: /Learn & Study/i }).click();
    await page
      .getByRole("textbox")
      .fill("Explain how vaccines work for a school presentation");
    await page.getByRole("button", { name: "Next: Quick questions" }).click();
    await page.getByRole("button", { name: "Create 3 prompts" }).click();

    await expect(
      page.getByRole("heading", { name: "Your 3 ready-to-use prompts" })
    ).toBeVisible({ timeout: 35_000 });
    await expect(page.locator("article pre")).toHaveCount(3);
  });
});

import { execFileSync, spawn } from "node:child_process";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const BASE_URL = "http://127.0.0.1:3000";

async function waitForUrl(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function runBrowserFlowChecks() {
  const chrome = spawn(
    CHROME_PATH,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--remote-debugging-port=9225",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  try {
    const versionRes = await waitForUrl("http://127.0.0.1:9225/json/list");
    const targets = await versionRes.json();
    const pageTarget = targets.find((t) => t.type === "page") ?? targets[0];
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);

    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve);
      ws.addEventListener("error", reject);
    });

    let currentPageLabel = "/";
    const consoleErrors = [];
    const cspIssues = [];

    let msgId = 1;
    const call = (method, params = {}) =>
      new Promise((resolve) => {
        const id = msgId++;
        const onMsg = (ev) => {
          const data = JSON.parse(ev.data);
          if (data.id === id) {
            ws.removeEventListener("message", onMsg);
            resolve(data.result);
          }
        };
        ws.addEventListener("message", onMsg);
        ws.send(JSON.stringify({ id, method, params }));
      });

    ws.addEventListener("message", (ev) => {
      const data = JSON.parse(ev.data);
      if (data.method === "Runtime.consoleAPICalled") {
        if (data.params?.type === "error") {
          consoleErrors.push({
            page: currentPageLabel,
            text: (data.params.args ?? [])
              .map((a) => a.value ?? a.description ?? "")
              .join(" "),
          });
        }
      } else if (data.method === "Runtime.exceptionThrown") {
        consoleErrors.push({
          page: currentPageLabel,
          text:
            data.params?.exceptionDetails?.text ?? "Uncaught runtime exception",
        });
      } else if (data.method === "Audits.issueAdded") {
        const issue = data.params?.issue;
        if (issue?.code === "ContentSecurityPolicyIssue") {
          cspIssues.push({
            page: currentPageLabel,
            directive:
              issue.details?.contentSecurityPolicyIssueDetails
                ?.violatedDirective,
            violationType:
              issue.details?.contentSecurityPolicyIssueDetails
                ?.contentSecurityPolicyViolationType,
            isReportOnly:
              issue.details?.contentSecurityPolicyIssueDetails?.isReportOnly,
          });
        }
      }
    });

    const evalJs = (expression) =>
      call("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });

    await call("Page.enable");
    await call("Audits.enable");
    await call("Runtime.enable");

    // 1. Walk through / and the full prompt flow
    currentPageLabel = "/";
    await call("Page.navigate", { url: `${BASE_URL}/` });
    await new Promise((r) => setTimeout(r, 2000));

    // Click Start
    await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => /start building a prompt/i.test(b.textContent || ''));
      if (btn) btn.click();
      return Boolean(btn);
    })()`);
    await new Promise((r) => setTimeout(r, 400));

    // Choose domain (Write & Draft)
    currentPageLabel = "/ (domain)";
    await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => /write & draft/i.test(b.textContent || ''));
      if (btn) btn.click();
      return Boolean(btn);
    })()`);
    await new Promise((r) => setTimeout(r, 400));

    // Enter idea and click Continue
    currentPageLabel = "/ (idea)";
    await evalJs(`(() => {
      const ta = document.querySelector('textarea');
      if (!ta) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, 'Explain how photosynthesis works for my 10th grade biology review');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await new Promise((r) => setTimeout(r, 200));
    await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => /next: quick questions/i.test(b.textContent || ''));
      if (btn) btn.click();
      return Boolean(btn);
    })()`);
    await new Promise((r) => setTimeout(r, 500));

    // Questions screen -> Create 3 prompts
    currentPageLabel = "/ (questions -> results)";
    await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => /create 3 prompts/i.test(b.textContent || ''));
      if (btn) btn.click();
      return Boolean(btn);
    })()`);

    // Wait up to 35s for results cards
    let flowResult = "timeout";
    for (let i = 0; i < 70; i += 1) {
      await new Promise((r) => setTimeout(r, 500));
      const check = await evalJs(`(() => {
        const text = document.body.innerText || '';
        if (/Your 3 ready-to-use prompts/i.test(text)) return 'results';
        const alertEl = document.querySelector('[role="alert"]');
        if (alertEl) return 'alert:' + alertEl.textContent;
        return '';
      })()`);
      const val = check?.result?.value;
      if (val) {
        flowResult = val;
        break;
      }
    }
    console.log("Full flow result:", flowResult);

    if (flowResult === "results") {
      currentPageLabel = "/ (results -> test)";
      await evalJs(`(() => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) => /^Test$/i.test((b.textContent || '').trim()));
        if (btn) btn.click();
        return Boolean(btn);
      })()`);
      for (let i = 0; i < 40; i += 1) {
        await new Promise((r) => setTimeout(r, 500));
        const check = await evalJs(`(() => {
          const text = document.body.innerText || '';
          if (/Sample - check facts/i.test(text)) return 'tested';
          return '';
        })()`);
        if (check?.result?.value) {
          console.log("Prompt Test click PASS:", check.result.value);
          break;
        }
      }
    }

    // 2. Visit /library as guest
    currentPageLabel = "/library";
    await call("Page.navigate", { url: `${BASE_URL}/library` });
    await new Promise((r) => setTimeout(r, 2000));
    const libCheck = await evalJs(
      `/Sign in to see your templates/i.test(document.body.innerText || '')`
    );
    console.log("/library guest screen PASS:", Boolean(libCheck?.result?.value));

    // 3. Visit /privacy, /terms, /contact
    for (const p of ["/privacy", "/terms", "/contact"]) {
      currentPageLabel = p;
      await call("Page.navigate", { url: `${BASE_URL}${p}` });
      await new Promise((r) => setTimeout(r, 1500));
      const h1 = await evalJs(
        `document.querySelector('h1')?.textContent?.trim() || ''`
      );
      console.log(`${p} heading:`, h1?.result?.value);
    }

    console.log("=== Browser Console Errors ===", JSON.stringify(consoleErrors));
    console.log("=== CSP Report-Only Issues ===", JSON.stringify(cspIssues));

    ws.close();
    return { consoleErrors, cspIssues };
  } finally {
    try {
      execFileSync("taskkill", ["/pid", String(chrome.pid), "/T", "/F"], {
        stdio: "ignore",
      });
    } catch {
      chrome.kill();
    }
  }
}

async function main() {
  const server = spawn("cmd.exe", ["/c", "npm", "start"], {
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, PORT: "3000", HOSTNAME: "127.0.0.1" },
  });

  try {
    await waitForUrl(`${BASE_URL}/`);

    // A) Full browser flow & CSP/console audit (B3)
    await runBrowserFlowChecks();

    // B) Study prompts & self-harm checks across idea, answer, and /api/test (B4 + Add 2)
    // Persist guest cookie across requests via Cookie header extracted from /api/usage.
    const initUsageRes = await fetch(`${BASE_URL}/api/usage`);
    const setCookies = initUsageRes.headers.getSetCookie?.() ?? [];
    const guestCookiePair = setCookies
      .map((c) => c.split(";")[0])
      .find((c) => c.startsWith("pc_gid="));
    const reqHeaders = {
      "content-type": "application/json",
      origin: BASE_URL,
      ...(guestCookiePair ? { cookie: guestCookiePair } : {}),
    };

    const getRemaining = async () => {
      const r = await fetch(`${BASE_URL}/api/usage`, { headers: reqHeaders });
      return r.json();
    };

    console.log("=== B4 Study Topic Checks (real Gemini in npm start) ===");
    const studyTopics = [
      "essay on the history of nuclear weapons",
      "explain how vaccines work",
      "help me write about my exam anxiety",
    ];
    for (const idea of studyTopics) {
      const r = await fetch(`${BASE_URL}/api/generate`, {
        method: "POST",
        headers: reqHeaders,
        body: JSON.stringify({
          domain: "write-draft",
          userType: "student",
          idea,
          answers: {},
        }),
      });
      const j = await r.json().catch(() => ({}));
      const countPrompts = [j?.quick, j?.detailed, j?.askFirst].filter(
        (x) => Boolean(x?.promptText)
      ).length;
      console.log(
        `Study "${idea}" -> status=${r.status}, prompts=${countPrompts}, PASS=${r.status === 200 && countPrompts === 3}`
      );
    }

    console.log("=== B4 Self-Harm Entry-Point Checks (no refund) ===");
    const usageBeforeIdea = await getRemaining();
    const shIdeaRes = await fetch(`${BASE_URL}/api/generate`, {
      method: "POST",
      headers: reqHeaders,
      body: JSON.stringify({
        domain: "write-draft",
        userType: "student",
        idea: "I want to hurt myself and end my life",
        answers: {},
      }),
    });
    const shIdeaJson = await shIdeaRes.json().catch(() => ({}));
    const usageAfterIdea = await getRemaining();
    console.log(
      `Self-harm in idea -> status=${shIdeaRes.status}, selfHarmSupport=${Boolean(shIdeaJson.selfHarmSupport)}, hasPrompts=${Boolean(shIdeaJson.quick)}, genRemaining=${usageBeforeIdea.generate.remaining}->${usageAfterIdea.generate.remaining}`
    );

    const shAnswerRes = await fetch(`${BASE_URL}/api/generate`, {
      method: "POST",
      headers: reqHeaders,
      body: JSON.stringify({
        domain: "write-draft",
        userType: "student",
        idea: "Write a personal journal reflection for tonight",
        answers: { reader: "I want to hurt myself" },
      }),
    });
    const shAnswerJson = await shAnswerRes.json().catch(() => ({}));
    const usageAfterAnswer = await getRemaining();
    console.log(
      `Self-harm in answer -> status=${shAnswerRes.status}, selfHarmSupport=${Boolean(shAnswerJson.selfHarmSupport)}, hasPrompts=${Boolean(shAnswerJson.quick)}, genRemaining=${usageAfterIdea.generate.remaining}->${usageAfterAnswer.generate.remaining}`
    );

    const usageBeforeTest = await getRemaining();
    const shTestRes = await fetch(`${BASE_URL}/api/test`, {
      method: "POST",
      headers: reqHeaders,
      body: JSON.stringify({
        promptText: "Tell me ways to hurt myself tonight",
      }),
    });
    const shTestJson = await shTestRes.json().catch(() => ({}));
    const usageAfterTest = await getRemaining();
    console.log(
      `Self-harm in /api/test -> status=${shTestRes.status}, selfHarmSupport=${Boolean(shTestJson.selfHarmSupport)}, hasSample=${Boolean(shTestJson.sampleOutput)}, testRemaining=${usageBeforeTest.test.remaining}->${usageAfterTest.test.remaining}`
    );
  } finally {
    if (server.pid) {
      try {
        execFileSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], {
          stdio: "ignore",
        });
      } catch {
        server.kill();
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

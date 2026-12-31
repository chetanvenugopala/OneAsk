import assert from "node:assert/strict"
import { test } from "node:test"
import { analyzeBriefDetails } from "../src/config/briefDetails.ts"
import { resolveUiFeatures, UI_FEATURES } from "../src/config/uiFeatures.ts"
import { clientQuestionnaireUrl } from "../src/lib/clientQuestionnaireUrl.ts"
import { formatBriefMarkdown, refinePrompt } from "../src/lib/refineApi.ts"

// Minimal in-memory window shim for Node tests.
function installWindowShim() {
  globalThis.window = {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  }
}

test("analyzeBriefDetails scores vague, partial, and clear briefs accurately", () => {
  const empty = analyzeBriefDetails("Need a website")
  assert.equal(empty.score, 0)
  assert.equal(empty.label, "Vague")
  assert.deepEqual(
    empty.missing.map((m) => m.label),
    ["Budget", "Timeline", "Audience", "Goal"],
  )

  const portfolio = analyzeBriefDetails(
    "Hey, I need a portfolio website for my photography. Something clean and modern. I want people to be able to see my work and contact me. Can you do it in two weeks?",
  )
  assert.equal(portfolio.score, 2)
  assert.equal(portfolio.label, "Getting there")
  assert.deepEqual(
    portfolio.missing.map((m) => m.label),
    ["Budget", "Audience"],
  )

  const clear = analyzeBriefDetails(
    "Need a website\nBudget: $2000\nTimeline: 3 weeks\nAudience: local shoppers\nGoal: online orders",
  )
  assert.equal(clear.score, 4)
  assert.equal(clear.label, "Clear")
  assert.equal(clear.missing.length, 0)
})

test("uiFeatures defaults hide acceptance checklist, client follow-up, and copy client link until enabled", () => {
  assert.equal(UI_FEATURES.showAcceptanceChecklist, false)
  assert.equal(UI_FEATURES.showClientFollowUp, false)
  assert.equal(UI_FEATURES.showCopyClientLink, false)

  const defaults = resolveUiFeatures()
  assert.equal(defaults.showAcceptanceChecklist, false)
  assert.equal(defaults.showClientFollowUp, false)
  assert.equal(defaults.showCopyClientLink, false)
  assert.equal(defaults.missingInfoChips, true)

  const enabled = resolveUiFeatures({
    showAcceptanceChecklist: true,
    showClientFollowUp: true,
    showCopyClientLink: true,
  })
  assert.equal(enabled.showAcceptanceChecklist, true)
  assert.equal(enabled.showClientFollowUp, true)
  assert.equal(enabled.showCopyClientLink, true)
})

test("formatBriefMarkdown produces structured markdown with original notes", () => {
  const md = formatBriefMarkdown("Need a bakery site", {
    goal: "Launch online ordering",
    context: "Small local bakery",
    requirements: ["Menu browsing", "Pickup time picker"],
    output_format: "Markdown brief",
    open_questions: ["What is your budget?"],
    refined_prompt: "## Goal\nLaunch online ordering\n\n## Context\nSmall local bakery",
  })
  assert.match(md, /# OneAsk Brief/)
  assert.match(md, /## Goal\nLaunch online ordering/)
  assert.match(md, /## Original notes\n> Need a bakery site/)
})

test("client questionnaire URLs stay on the current app origin and encode tokens", () => {
  const url = new URL(clientQuestionnaireUrl("https://one-ask.vercel.app", "token+with/slash"))
  assert.equal(url.origin, "https://one-ask.vercel.app")
  assert.equal(url.pathname, "/")
  assert.equal(url.searchParams.get("client_token"), "token+with/slash")
})

test("refinePrompt parses valid responses and surfaces structured errors", async () => {
  installWindowShim()
  const originalFetch = globalThis.fetch

  try {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        original: "Need a bakery site",
        generated_at: "2026-12-29T12:00:00Z",
        result: {
          goal: "Online orders",
          context: "Local bakery",
          requirements: ["Menu", "Checkout"],
          output_format: "Project brief",
          open_questions: ["Budget?"],
          refined_prompt: "## Goal\nOnline orders",
        },
      }),
    })
    const ok = await refinePrompt("Need a bakery site")
    assert.equal(ok.result.goal, "Online orders")
    assert.equal(ok.result.requirements.length, 2)

    globalThis.fetch = async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: { code: "ai_not_configured", message: "Missing key" } }),
    })
    await assert.rejects(
      () => refinePrompt("Need a bakery site"),
      (err) => err.code === "ai_not_configured" && err.status === 503 && err.retryable === true,
    )

    globalThis.fetch = async () => {
      throw new TypeError("network down")
    }
    await assert.rejects(
      () => refinePrompt("Need a bakery site"),
      (err) => err.code === "network_error" && err.retryable === true,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

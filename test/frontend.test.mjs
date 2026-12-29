import assert from "node:assert/strict"
import { test } from "node:test"
import { analyzeBriefDetails } from "../src/config/briefDetails.ts"
import { formatBriefMarkdown, refinePrompt } from "../src/lib/refineApi.ts"
import { addBriefHistoryEntry, BRIEF_HISTORY_KEY, loadBriefHistory, removeBriefHistoryEntry } from "../src/lib/briefHistory.ts"

// Minimal in-memory window/localStorage shim for Node tests.
function installStorageShim() {
  const store = new Map()
  globalThis.window = {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    },
  }
  return store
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

test("refinePrompt parses valid responses and surfaces structured errors", async () => {
  installStorageShim()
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

test("brief history saves, loads, deletes, and handles corrupt JSON", () => {
  const store = installStorageShim()
  store.set(BRIEF_HISTORY_KEY, "{broken json")
  assert.deepEqual(loadBriefHistory(), [])

  const result = {
    goal: "G",
    context: "C",
    requirements: [],
    output_format: "MD",
    open_questions: [],
    refined_prompt: "## Goal\nG",
  }
  const list1 = addBriefHistoryEntry([], { name: "Bakery", original: "Need bakery site", result })
  assert.equal(list1.length, 1)
  assert.equal(loadBriefHistory().length, 1)

  const list2 = removeBriefHistoryEntry(list1, list1[0].id)
  assert.equal(list2.length, 0)
  assert.equal(loadBriefHistory().length, 0)
})

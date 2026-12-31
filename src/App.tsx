"use client"

import * as React from "react"
import MosaicPromptTemplate, { type MosaicBrief, type MosaicBriefItem, type MosaicDeliverable, type MosaicSubmit } from "@/components/ui/mosaic-prompt-template"

const API_BASE_URL = (import.meta.env.VITE_ONEASK_API_URL || "").replace(/\/+$/, "")

type ServiceStatus = {
  state: "checking" | "ready" | "unavailable"
  message: string
  refinementAvailable: boolean
}

type HealthyResponse = {
  status: "ok"
  checks: {
    database: {
      status: "ok"
      adapter: "sqlite" | "postgresql"
      schema_version: number
    }
  }
  capabilities: {
    extraction: "ai" | "local_rules"
    prompt_refinement: boolean
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function isHealthyResponse(value: unknown): value is HealthyResponse {
  if (!isRecord(value) || value.status !== "ok" || !isRecord(value.checks) ||
      !isRecord(value.checks.database) || !isRecord(value.capabilities)) {
    return false
  }

  return value.checks.database.status === "ok" &&
    ["sqlite", "postgresql"].includes(String(value.checks.database.adapter)) &&
    typeof value.checks.database.schema_version === "number" &&
    ["ai", "local_rules"].includes(String(value.capabilities.extraction)) &&
    typeof value.capabilities.prompt_refinement === "boolean"
}

function isBriefItem(value: unknown): value is MosaicBriefItem {
  return isRecord(value) &&
    typeof value.key === "string" &&
    typeof value.label === "string" &&
    typeof value.question === "string" &&
    ["confirmed", "assumption", "missing"].includes(String(value.status)) &&
    (typeof value.value === "string" || value.value === null) &&
    (typeof value.evidence_quote === "string" || value.evidence_quote === null) &&
    typeof value.approved === "boolean"
}

function isDeliverable(value: unknown): value is MosaicDeliverable {
  return isRecord(value) &&
    typeof value.key === "string" &&
    typeof value.title === "string" &&
    typeof value.done === "boolean"
}

function isBrief(value: unknown): value is Omit<MosaicBrief, "deliverables"> {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.status !== "string" ||
      typeof value.source_text !== "string" || !Array.isArray(value.items) ||
      (value.next_question !== null && !isBriefItem(value.next_question))) {
    return false
  }

  return value.items.every(isBriefItem)
}

async function extractBrief({ prompt, model, signal }: MosaicSubmit): Promise<MosaicBrief> {
  const response = await fetch(`${API_BASE_URL}/api/public/briefs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      source_text: prompt,
      mode: model.toLowerCase().includes("fast") ? "fast" : "thorough",
    }),
    signal,
  })

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new Error("OneAsk returned an unreadable response. Please try again.")
  }

  if (!response.ok) {
    const apiError = isRecord(payload) && isRecord(payload.error) ? payload.error : null
    throw new Error(typeof apiError?.message === "string" ? apiError.message : `Brief extraction failed (${response.status}).`)
  }

  const brief = isRecord(payload) ? payload.brief : null
  const deliverables = isRecord(payload) ? payload.deliverables : null
  if (!isBrief(brief) || !Array.isArray(deliverables) || !deliverables.every(isDeliverable)) {
    throw new Error("OneAsk returned an incomplete brief. Please try again.")
  }
  return { ...brief, deliverables }
}

export default function Demo() {
  const [serviceStatus, setServiceStatus] = React.useState<ServiceStatus>({
    state: "checking",
    message: "Checking API and database…",
    refinementAvailable: false,
  })

  const checkService = React.useCallback(async () => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 5_000)
    setServiceStatus({ state: "checking", message: "Checking API and database…", refinementAvailable: false })

    try {
      const response = await fetch(`${API_BASE_URL}/api/health`, { signal: controller.signal })
      const payload: unknown = await response.json()
      if (!response.ok || !isHealthyResponse(payload)) {
        throw new Error("The API or database is unavailable.")
      }

      const database = payload.checks.database
      const capabilities = payload.capabilities
      setServiceStatus({
        state: "ready",
        message: `API and ${database.adapter} database connected · schema v${database.schema_version} · ${capabilities.extraction === "ai" ? "AI extraction" : "local extraction"}${capabilities.prompt_refinement ? " and refinement enabled" : ""}`,
        refinementAvailable: capabilities.prompt_refinement,
      })
    } catch {
      setServiceStatus({
        state: "unavailable",
        message: "The API or database could not be reached. Check the backend and retry.",
        refinementAvailable: false,
      })
    } finally {
      window.clearTimeout(timeout)
    }
  }, [])

  React.useEffect(() => {
    void checkService()
  }, [checkService])

  return (
    <MosaicPromptTemplate
      onSubmit={extractBrief}
      serviceStatus={serviceStatus}
      onCheckService={checkService}
      platforms={[]}
      attachmentsEnabled={false}
      featureFlags={{ showClientFollowUp: true }}
      brand="OneAsk"
      headline={["Messy client ask.", "Clear next steps."]}
      composerPlaceholder="Paste the client’s website request..."
      prompts={[
        "Need a website for my bakery, should look good, need it soon...",
        "We need a booking site for our yoga studio, but are not sure what pages...",
        "Can you make a simple website for our new service and help us figure out the details...",
        "I need a website for dog grooming appointments, reminders, and online deposits.",
        "Help me build a membership website for a neighborhood art club with events and member profiles.",
        "We need a home-repair booking site with service areas, quote requests, and a way to track jobs.",
      ]}
      models={["Fast extract", "Thorough brief"]}
      features={[
        { icon: "spark", title: "Start with the real ask", body: "Paste the client’s words as they sent them. No polished prompt or intake template required." },
        { icon: "eye", title: "Keep evidence in view", body: "Confirmed details retain an exact client quote. Uncertain details stay labeled as assumptions." },
        { icon: "bars", title: "See what is still missing", body: "A website checklist surfaces open details instead of hiding gaps in a confident-sounding summary." },
        { icon: "chat", title: "Ask the next useful question", body: "Get the highest-priority unanswered question to ask directly, without sending clients to another page." },
        { icon: "code", title: "Keep the brief grounded", body: "Review each confirmed detail against the client's words, see assumptions and open questions, and clarify the brief before work begins." },
        { icon: "rocket", title: "Follow up without losing control", body: "Edit a ready-to-send message for the next blocker. OneAsk never sends it automatically." },
      ]}
      featuresTitle="Clarity before build"
      featuresLede="OneAsk turns a rough website request into a source-backed brief, making clear what was said, what is uncertain, and what still needs an answer."
      plans={[
        {
          name: "Portfolio website",
          badge: "Freelance",
          blurb: "Hey, I need a portfolio website for my photography. Something clean and modern. I want people to be able to see my work and contact me. Can you do it in two weeks?",
          cta: "Try this prompt",
          featured: true,
        },
        {
          name: "Online store",
          badge: "Small business",
          blurb: "We run a small bakery and want to start taking orders online. Customers should pick items, choose a pickup time and pay. We're not sure about the budget yet.",
          cta: "Try this prompt",
        },
        {
          name: "Restaurant website",
          badge: "Local business",
          blurb: "We need a restaurant website with the menu, opening hours, location, and a way to request a table. We want it ready before summer.",
          cta: "Try this prompt",
        },
        {
          name: "Event website",
          badge: "Events",
          blurb: "We're hosting a college tech fest next month and need a website with the schedule, speakers and registration. It should look exciting. Can you help?",
          cta: "Try this prompt",
        },
        {
          name: "Nonprofit website",
          badge: "Community",
          blurb: "Our neighborhood nonprofit needs a website that explains our programs, shares upcoming events, and makes it easy to contact us or volunteer.",
          cta: "Try this prompt",
        },
        {
          name: "Home services website",
          badge: "Small business",
          blurb: "We repair homes across three towns and need a website with our service areas, a quote request form, and examples of recent work.",
          cta: "Try this prompt",
        },
      ]}
      pricingTitle="Start with a messy request"
      pricingLede="Pick an example and watch it become a clear brief."
      currency=""
      footerNote="Clear briefs. Better builds."
      enableRefinement={serviceStatus.state === "ready" && serviceStatus.refinementAvailable}
    />
  )
}

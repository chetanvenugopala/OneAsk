"use client"

import MosaicPromptTemplate, { type MosaicBrief, type MosaicBriefItem, type MosaicDeliverable, type MosaicSubmit } from "@/components/ui/mosaic-prompt-template"
import ClientQuestionnaire from "@/components/ClientQuestionnaire"
import { clientQuestionnaireUrl } from "@/lib/clientQuestionnaireUrl"

const API_BASE_URL = (import.meta.env.VITE_ONEASK_API_URL || "").replace(/\/+$/, "")

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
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

async function extractBrief({ prompt, model, signal, questionOverrides }: MosaicSubmit): Promise<MosaicBrief> {
  const response = await fetch(`${API_BASE_URL}/api/public/briefs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      source_text: prompt,
      mode: model.toLowerCase().includes("fast") ? "fast" : "thorough",
      question_overrides: questionOverrides || {},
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
  const clientToken = isRecord(payload) && typeof payload.client_token === "string" ? payload.client_token : null
  const clientUrl = isRecord(payload) && typeof payload.client_url === "string" ? payload.client_url : null
  if (!isBrief(brief) || !Array.isArray(deliverables) || !deliverables.every(isDeliverable)) {
    throw new Error("OneAsk returned an incomplete brief. Please try again.")
  }
  const sameOriginClientUrl = clientToken
    ? clientQuestionnaireUrl(window.location.origin, clientToken)
    : undefined
  return { ...brief, deliverables, client_url: sameOriginClientUrl || clientUrl || undefined }
}

export default function Demo() {
  const clientToken = new URLSearchParams(window.location.search).get("client_token")
  if (clientToken) return <ClientQuestionnaire token={clientToken} />

  return (
    <MosaicPromptTemplate
      onSubmit={extractBrief}
      platforms={[]}
      attachmentsEnabled={false}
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
        { icon: "chat", title: "Get one useful answer", body: "Share a client link that asks the highest-priority question first and lets clients clarify or approve assumptions." },
        { icon: "code", title: "Turn the brief into a handoff", body: "Track acceptance criteria and deliverables, then copy or download a Markdown brief." },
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
      enableRefinement
    />
  )
}

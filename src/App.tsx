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
      headline={["Turn vague asks", "into clear briefs"]}
      prompts={[
        "Need a website for my bakery, should look good, need it soon...",
        "We need a booking site for our yoga studio, but are not sure what pages...",
        "Can you make a simple site for our new service and help us figure out the details...",
        "I need a mobile app for dog grooming appointments, reminders, and online deposits.",
        "Help me build a membership site for a neighborhood art club with events and member profiles.",
        "We need a home-repair booking site with service areas, quote requests, and a way to track jobs.",
      ]}
      models={["Fast extract", "Thorough brief"]}
      features={[
        { icon: "spark", title: "Paste the real ask", body: "Start with the client’s words, however vague. OneAsk turns the raw request into a working brief." },
        { icon: "eye", title: "Facts stay separate", body: "Confirmed, Assumption and Missing keep facts and guesses separate. ‘Not sure’ becomes an assumption for client approval." },
        { icon: "bars", title: "See what is blocked", body: "Get a deliverables checklist and questions ranked by the work they unblock: design, build, then later." },
        { icon: "chat", title: "Ask one at a time", body: "Send a private client link that keeps the conversation focused instead of dropping a long questionnaire." },
        { icon: "code", title: "Quote the client", body: "Confirmed items retain an exact client quote; assumptions stay clearly marked for review." },
        { icon: "rocket", title: "Review and approve", body: "Draft follow-ups, review the answers, and get a brief the developer and client can approve together." },
      ]}
      featuresTitle="Clarity before build"
      featuresLede="OneAsk helps freelance developers and small agencies replace guesswork with a shared, reviewable brief."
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
          name: "App redesign",
          badge: "Product team",
          blurb: "Our app feels outdated and users keep dropping off during signup. We want a redesign, but we can't break anything for existing users. What would you need from us?",
          cta: "Try this prompt",
        },
        {
          name: "Event website",
          badge: "Events",
          blurb: "We're hosting a college tech fest next month and need a website with the schedule, speakers and registration. It should look exciting. Can you help?",
          cta: "Try this prompt",
        },
        {
          name: "Marketing campaign",
          badge: "Marketing",
          blurb: "We're launching a new skincare product and want people talking about it on social media. We have a small budget and no idea where to start.",
          cta: "Try this prompt",
        },
        {
          name: "Internal dashboard",
          badge: "Operations",
          blurb: "Our team tracks orders in spreadsheets and it's getting messy. We need one place to see what's pending, delayed or done. What can you build?",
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

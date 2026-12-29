"use client"

import MosaicPromptTemplate from "@/components/ui/mosaic-prompt-template"

export default function Demo() {
  return (
    <MosaicPromptTemplate
      brand="OneAsk"
      headline={["Turn vague asks", "into clear briefs"]}
      prompts={[
        "Need a website for my bakery, should look good, need it soon...",
        "We need a booking site for our yoga studio, but are not sure what pages...",
        "Can you make a simple site for our new service and help us figure out the details...",
      ]}
      platforms={[
        { label: "Client brief", icon: "window" },
        { label: "Question flow", icon: "chat" },
        { label: "Deliverables", icon: "bars" },
        { label: "Private link", icon: "eye" },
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
        { name: "Solo", price: 0, blurb: "For a developer turning a first request into a clear next step.", features: ["Raw request to brief", "Deliverables checklist", "Prioritised questions"], cta: "Try OneAsk" },
        { name: "Studio", price: 19, blurb: "For small agencies handling several client conversations at once.", features: ["Everything in Solo", "Private client links", "Follow-up drafts", "Review and approval flow"], cta: "Use with clients", featured: true, badge: "For small teams" },
        { name: "Team", price: 49, blurb: "For teams that want a consistent discovery process.", features: ["Everything in Studio", "Shared briefs", "Team responsibilities", "Client-ready handoff"], cta: "Bring the team" },
      ]}
      pricingTitle="A calmer first conversation"
      pricingLede="Start with the request you already have. Bring structure to the next question."
      currency=""
      footerNote="Clear briefs. Better builds."
    />
  )
}

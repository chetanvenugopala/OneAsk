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
        {
          name: "Portfolio website",
          badge: "Freelance",
          blurb: "Hey, I need a portfolio website for my photography. Something clean and modern. I want people to be able to see my work and contact me. Can you do it in two weeks?",
          cta: "Try this prompt",
        },
        {
          name: "Online store",
          badge: "Small business",
          blurb: "We run a small bakery and want to start taking orders online. Customers should pick items, choose a pickup time and pay. We're not sure about the budget yet.",
          cta: "Try this prompt",
          featured: true,
        },
        {
          name: "App redesign",
          badge: "Product team",
          blurb: "Our app feels outdated and users keep dropping off during signup. We want a redesign, but we can't break anything for existing users. What would you need from us?",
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

export type BriefDetailKey = "budget" | "timeline" | "audience" | "goal"

export type BriefDetailCheck = {
  key: BriefDetailKey
  label: string
  insertText: string
  pattern: RegExp
}

export const BRIEF_DETAIL_CHECKS: BriefDetailCheck[] = [
  {
    key: "budget",
    label: "Budget",
    insertText: "Budget: ",
    pattern: /\bbudget\b|\bcost\b|\bprice\b|\bpricing\b|\bspend\b|\bafford\b|\b\d+\s*(k|usd|eur|gbp|inr|dollars?|pounds?|euros?|rupees?)\b|[$€£₹]\s*\d/i,
  },
  {
    key: "timeline",
    label: "Timeline",
    insertText: "Timeline: ",
    pattern: /\btimeline\b|\bdeadline\b|\blaunch\b|\bby\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|tomorrow|next\s+\w+|end\s+of)\b|\b(today|tomorrow|asap|soon|urgent|\d+\s*(days?|weeks?|months?)|(?:one|two|three|four|five|six|seven|eight|nine|ten)\s*(days?|weeks?|months?))\b/i,
  },
  {
    key: "audience",
    label: "Audience",
    insertText: "Audience: ",
    pattern: /\baudience\b|\btarget\b|\bcustomers?\b|\busers?\b|\bclients?\b|\bbuyers?\b|\bshoppers?\b|\bstudents?\b|\bmembers?\b|\bfamilies\b|\bparents?\b|\bkids?\b|\bbeginners?\b|\bprofessionals?\b|\bteams?\b|\bb2b\b|\bb2c\b|\bvisitors?\b|\breaders?\b/i,
  },
  {
    key: "goal",
    label: "Goal",
    insertText: "Goal: ",
    pattern: /\bgoal\b|\bobjective\b|\bpurpose\b|\bso\s+that\b|\bincrease\b|\bboost\b|\bconvert\b|\bconversion\b|\bbookings?\b|\bsales\b|\bsign\s*-?\s*ups?\b|\borders?\b|\bleads?\b|\bcontact\s+me\b|\bget\s+more\b|\breduce\b|\bdrop\s*-?\s*off\b|\bportfolio\b|\bredesign\b/i,
  },
]

export type BriefDetailAnalysis = {
  missing: BriefDetailCheck[]
  score: number
  total: number
  label: "Vague" | "Getting there" | "Clear"
}

export function analyzeBriefDetails(text: string): BriefDetailAnalysis {
  const missing = BRIEF_DETAIL_CHECKS.filter((item) => !item.pattern.test(text))
  const total = BRIEF_DETAIL_CHECKS.length
  const score = total - missing.length
  const label = score === total ? "Clear" : score >= 2 ? "Getting there" : "Vague"
  return { missing, score, total, label }
}

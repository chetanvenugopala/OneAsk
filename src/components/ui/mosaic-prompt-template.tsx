"use client"

import * as React from "react"
import { gsap } from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import { UI_FEATURES } from "@/config/uiFeatures"
import { analyzeBriefDetails } from "@/config/briefDetails"
import { BeforeAfterSlider } from "@/components/ui/BeforeAfterSlider"
import { formatBriefMarkdown, refinePrompt, type RefinedBrief } from "@/lib/refineApi"

/*
 * Mosaic Prompt Template: a landing page for an app builder you talk to.
 * One sticky WebGL sky sits behind the whole page and changes with it: a
 * mosaic of soft light tiles behind the composer, a diagonal prism on slate
 * behind the features, and spectral silk waves on plum behind the pricing.
 * Between sections the sky does not fade, it re-tiles, cell by cell, from
 * the bottom up.
 *
 * The headlines are set in a pixel face drawn in code (every pixel is an
 * SVG square), so nothing is downloaded: the pixels fly in and assemble on
 * load, step aside from the pointer, and scatter glyph by glyph as you
 * scroll away. The composer works: a typing placeholder, platform chips, a
 * model menu, attachments and a send button that morphs the card into a
 * build log and then into a result. When supplied, `onSubmit` can generate
 * that result; otherwise the template retains its animated demo preview.
 */

export type MosaicIcon = "spark" | "eye" | "code" | "chat" | "phone" | "rocket" | "window" | "bars" | "game" | "bolt"

export type MosaicFeature = {
  icon: MosaicIcon
  title: string
  body: string
}

export type MosaicPlan = {
  name: string
  /** Monthly price in whole currency units. Yearly shows this less `yearlyDiscount`. */
  price?: number
  blurb: string
  features?: string[]
  cta: string
  featured?: boolean
  badge?: string
}

export type MosaicPlatform = {
  label: string
  icon: MosaicIcon
}

export type MosaicAccent = "ice" | "ember" | "lime"

export type MosaicSubmit = {
  prompt: string
  platform: string
  model: string
  files: string[]
  questionOverrides?: Record<string, string>
  signal?: AbortSignal
}

export type MosaicBriefItem = {
  key: string
  label: string
  question: string
  status: "confirmed" | "assumption" | "missing"
  value: string | null
  evidence_quote: string | null
  approved: boolean
}

export type MosaicDeliverable = {
  key: string
  title: string
  done: boolean
}

export type MosaicAcceptanceCriterion = {
  key: string
  label: string
  requirement: string
  evidence_quote: string
  done: boolean
}

export type MosaicBrief = {
  id: string
  status: string
  source_text: string
  items: MosaicBriefItem[]
  next_question: MosaicBriefItem | null
  deliverables: MosaicDeliverable[]
  acceptance_criteria?: MosaicAcceptanceCriterion[]
  version?: number
  client_url?: string
}

type SavedBriefDraft = {
  id: string
  source_text: string
  updated_at: string
  brief: MosaicBrief | null
  checked_criteria: string[]
  question_overrides: Record<string, string>
}

const SAVED_DRAFTS_KEY = "oneask:saved-drafts:v1"
const SAVED_QUESTIONS_KEY = "oneask:question-templates:v1"
const QUESTION_CATEGORIES = [
  { key: "purpose", label: "Website goal" },
  { key: "audience", label: "Target audience" },
  { key: "pages", label: "Pages and structure" },
  { key: "features", label: "Required features" },
  { key: "content", label: "Text and media" },
  { key: "brand_assets", label: "Branding" },
  { key: "domain_hosting", label: "Domain and hosting" },
  { key: "timeline", label: "Timeline" },
  { key: "integrations", label: "External services" },
  { key: "budget", label: "Budget" },
  { key: "maintenance", label: "Ongoing updates" },
]

type ReusableQuestionTemplate = { id: string; key: string; question: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isQuestionOverrides(value: unknown): value is Record<string, string> {
  return isRecord(value) &&
    Object.entries(value).every(([key, question]) =>
      QUESTION_CATEGORIES.some((category) => category.key === key) &&
      typeof question === "string" && question.trim().length > 0 && question.length <= 500
    )
}

function isMosaicBrief(value: unknown): value is MosaicBrief {
  if (typeof value !== "object" || value === null) return false
  const brief = value as Partial<MosaicBrief>
  return typeof brief.id === "string" &&
    typeof brief.source_text === "string" &&
    Array.isArray(brief.items) &&
    Array.isArray(brief.deliverables)
}

function loadSavedDrafts(): { drafts: SavedBriefDraft[]; error: string } {
  try {
    const raw = window.localStorage.getItem(SAVED_DRAFTS_KEY)
    if (!raw) return { drafts: [], error: "" }
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return { drafts: [], error: "Saved drafts could not be read." }
    const normalized: unknown[] = value.map((draft: unknown) =>
      isRecord(draft) && !("question_overrides" in draft)
        ? { ...draft, question_overrides: {} }
        : draft
    )
    return {
      drafts: normalized.filter((draft): draft is SavedBriefDraft =>
        isRecord(draft) &&
        typeof draft.id === "string" &&
        typeof draft.source_text === "string" &&
        typeof draft.updated_at === "string" &&
        (draft.brief === null || isMosaicBrief(draft.brief)) &&
        Array.isArray(draft.checked_criteria) &&
        draft.checked_criteria.every((key: unknown) => typeof key === "string") &&
        isQuestionOverrides(draft.question_overrides)
      ),
      error: "",
    }
  } catch {
    return { drafts: [], error: "Saved drafts are unavailable in this browser." }
  }
}

function loadReusableQuestions(): { questions: ReusableQuestionTemplate[]; error: string } {
  try {
    const raw = window.localStorage.getItem(SAVED_QUESTIONS_KEY)
    if (!raw) return { questions: [], error: "" }
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return { questions: [], error: "Saved question templates could not be read." }
    return {
      questions: value.filter((item): item is ReusableQuestionTemplate =>
        typeof item === "object" && item !== null &&
        typeof item.id === "string" &&
        QUESTION_CATEGORIES.some((category) => category.key === item.key) &&
        typeof item.question === "string" && item.question.trim().length > 0 && item.question.length <= 500
      ),
      error: "",
    }
  } catch {
    return { questions: [], error: "Question templates are unavailable in this browser." }
  }
}

export interface MosaicPromptTemplateProps {
  /** Wordmark next to the F mark, and the big pixel word in the footer. */
  brand?: string
  /** The hero headline, one entry per line, drawn in the pixel face. */
  headline?: string[]
  /** Placeholder shown while the composer is focused. */
  composerPlaceholder?: string
  /** Example prompts the placeholder types out, one after another. */
  prompts?: string[]
  platforms?: MosaicPlatform[]
  models?: string[]
  features?: MosaicFeature[]
  featuresTitle?: string
  featuresLede?: string
  plans?: MosaicPlan[]
  pricingTitle?: string
  pricingLede?: string
  currency?: string
  /** Fraction taken off the monthly price when billed yearly. */
  yearlyDiscount?: number
  footerNote?: string
  /** `ice` (the reference), `ember` or `lime`: the send button, highlights and a touch of the sky. */
  accent?: MosaicAccent
  /** Height of one screen of the page. Must be a definite length. */
  height?: string
  /** Called with the prompt when the composer is sent. Return its extracted brief to show the results. */
  onSubmit?: (submission: MosaicSubmit) => Promise<MosaicBrief> | MosaicBrief
  /** Get Started and the logo. Defaults to scrolling home and focusing the composer. */
  onGetStarted?: () => void
  /** A pricing button. Defaults to scrolling home and focusing the composer. */
  onPlanSelect?: (plan: MosaicPlan, yearly: boolean) => void
  /** Enable calling the Ruby backend POST /api/refine endpoint on submit. */
  enableRefinement?: boolean
  /** Hide attachment controls when the submit handler does not process uploads. */
  attachmentsEnabled?: boolean
  className?: string
}

/* ------------------------------------------------------------------ */
/* Defaults                                                            */
/* ------------------------------------------------------------------ */

const DEFAULT_PROMPTS = [
  "A habit tracker with streaks, gentle reminders and a weekly recap...",
  "A booking app for a small yoga studio, with class passes and a waitlist...",
  "A shared grocery list that sorts itself by supermarket aisle...",
  "A dashboard for my store's daily sales, refunds and best sellers...",
]

const DEFAULT_PLATFORMS: MosaicPlatform[] = [
  { label: "Mobile app", icon: "phone" },
  { label: "Web app", icon: "window" },
  { label: "Dashboard", icon: "bars" },
  { label: "Game", icon: "game" },
]

const DEFAULT_MODELS = ["Turbo", "Studio", "Deep"]

const DEFAULT_FEATURES: MosaicFeature[] = [
  { icon: "spark", title: "Plain words in", body: "Describe screens, data and flows the way you would to a teammate. No spec template, no setup." },
  { icon: "eye", title: "Live preview", body: "Watch the app assemble while it builds, then click through every screen before anyone else sees it." },
  { icon: "code", title: "Code you own", body: "Readable React and React Native you can export, keep in your repo and go on editing anywhere." },
  { icon: "chat", title: "Edit by chatting", body: "Ask for a darker theme or one more tab. Changes land in the app you have, not in a fresh project." },
  { icon: "phone", title: "Phone and web", body: "One description, both targets. Layouts adapt to the screen they land on, down to the tap targets." },
  { icon: "rocket", title: "Ship in a click", body: "Publish to a link you can share when it feels right, and roll back just as fast when it does not." },
]

const DEFAULT_PLANS: MosaicPlan[] = [
  { name: "Starter", price: 0, blurb: "For trying an idea on a quiet evening.", features: ["5 builds a month", "Web previews", "Community templates"], cta: "Start free" },
  { name: "Pro", price: 24, blurb: "For makers shipping something every week.", features: ["Unlimited builds", "Mobile and web export", "Custom domains", "Every model, first in line"], cta: "Go Pro", featured: true, badge: "Most popular" },
  { name: "Team", price: 64, blurb: "For product teams who review before they ship.", features: ["Everything in Pro", "Shared workspaces", "Roles and review", "Single sign-on"], cta: "Bring the team" },
]

const ACCENTS = {
  ice: { a1: "#e8f6ff", a2: "#a9dcff", a3: "#5fb2f2", glow: "rgba(95,178,242,.42)", ink: "#06233a", gl: [0.55, 0.78, 1.0] },
  ember: { a1: "#fcc8a6", a2: "#f49d70", a3: "#e07a45", glow: "rgba(224,122,69,.42)", ink: "#3a1606", gl: [1.0, 0.62, 0.4] },
  lime: { a1: "#efffc4", a2: "#c4f26a", a3: "#8fcf2e", glow: "rgba(143,207,46,.38)", ink: "#1c2a05", gl: [0.72, 0.95, 0.38] },
}

/* ------------------------------------------------------------------ */
/* Pixel face                                                          */
/* ------------------------------------------------------------------ */

// #region pixel-font
/** Rows top to bottom, `#` lit. Capitals are 7 rows; lowercase descends into row 8. */
const GLYPHS: { [ch: string]: string } = {
  A: ".###./#...#/#...#/#####/#...#/#...#/#...#",
  B: "####./#...#/#...#/####./#...#/#...#/####.",
  C: ".###./#...#/#..../#..../#..../#...#/.###.",
  D: "####./#...#/#...#/#...#/#...#/#...#/####.",
  E: "#####/#..../#..../####./#..../#..../#####",
  F: "#####/#..../#..../####./#..../#..../#....",
  G: ".###./#...#/#..../#.###/#...#/#...#/.####",
  H: "#...#/#...#/#...#/#####/#...#/#...#/#...#",
  I: "###/.#./.#./.#./.#./.#./###",
  J: "..###/...#./...#./...#./...#./#..#./.##..",
  K: "#...#/#..#./#.#../##.../#.#../#..#./#...#",
  L: "#..../#..../#..../#..../#..../#..../#####",
  M: "#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#",
  N: "#...#/##..#/#.#.#/#..##/#...#/#...#/#...#",
  O: ".###./#...#/#...#/#...#/#...#/#...#/.###.",
  P: "####./#...#/#...#/####./#..../#..../#....",
  Q: ".###./#...#/#...#/#...#/#.#.#/#..#./.##.#",
  R: "####./#...#/#...#/####./#.#../#..#./#...#",
  S: ".####/#..../#..../.###./....#/....#/####.",
  T: "#####/..#../..#../..#../..#../..#../..#..",
  U: "#...#/#...#/#...#/#...#/#...#/#...#/.###.",
  V: "#...#/#...#/#...#/#...#/#...#/.#.#./..#..",
  W: "#...#/#...#/#...#/#.#.#/#.#.#/#.#.#/.#.#.",
  X: "#...#/#...#/.#.#./..#../.#.#./#...#/#...#",
  Y: "#...#/#...#/.#.#./..#../..#../..#../..#..",
  Z: "#####/....#/...#./..#../.#.../#..../#####",
  a: "...../...../.###./....#/.####/#...#/.####",
  b: "#..../#..../####./#...#/#...#/#...#/####.",
  c: "..../..../.###/#.../#.../#.../.###",
  d: "....#/....#/.####/#...#/#...#/#...#/.####",
  e: "...../...../.###./#...#/#####/#..../.###.",
  f: ".##/#../###/#../#../#../#..",
  g: "...../...../.####/#...#/#...#/.####/....#/.###.",
  h: "#..../#..../####./#...#/#...#/#...#/#...#",
  i: "#/./#/#/#/#/#",
  j: "..#/.../..#/..#/..#/..#/..#/##.",
  k: "#.../#.../#..#/#.#./##../#.#./#..#",
  l: "#./#./#./#./#./#./.#",
  m: "...../...../##.#./#.#.#/#.#.#/#...#/#...#",
  n: "...../...../####./#...#/#...#/#...#/#...#",
  o: "...../...../.###./#...#/#...#/#...#/.###.",
  p: "...../...../####./#...#/#...#/####./#..../#....",
  q: "...../...../.####/#...#/#...#/.####/....#/....#",
  r: "..../..../#.##/##../#.../#.../#...",
  s: "...../...../.####/#..../.###./....#/####.",
  t: ".#../.#../####/.#../.#../.#../..##",
  u: "...../...../#...#/#...#/#...#/#...#/.####",
  v: "...../...../#...#/#...#/#...#/.#.#./..#..",
  w: "...../...../#...#/#...#/#.#.#/#.#.#/.#.#.",
  x: "...../...../#...#/.#.#./..#../.#.#./#...#",
  y: "...../...../#...#/#...#/#...#/.####/....#/.###.",
  z: "...../...../#####/...#./..#../.#.../#####",
  "0": ".###./#...#/#..##/#.#.#/##..#/#...#/.###.",
  "1": "..#../.##../..#../..#../..#../..#../.###.",
  "2": ".###./#...#/....#/...#./..#../.#.../#####",
  "3": "####./....#/....#/.###./....#/....#/####.",
  "4": "...#./..##./.#.#./#..#./#####/...#./...#.",
  "5": "#####/#..../####./....#/....#/#...#/.###.",
  "6": ".###./#..../#..../####./#...#/#...#/.###.",
  "7": "#####/....#/...#./..#../.#.../.#.../.#...",
  "8": ".###./#...#/#...#/.###./#...#/#...#/.###.",
  "9": ".###./#...#/#...#/.####/....#/....#/.###.",
  ".": "././././././#",
  ",": "././././././#/#",
  "'": "#/#/././././.",
  "!": "#/#/#/#/#/./#",
  "?": ".###./#...#/....#/...#./..#../...../..#..",
  "-": ".../.../.../###/.../.../...",
  ":": "././#/././././#",
  "/": "....#/...#./...#./..#../.#.../.#.../#....",
  "&": ".##../#..#./#.#../.#.../#.#.#/#..#./.##.#",
  "$": "..#../.####/#.#../.###./..#.#/####./..#..",
  "+": "...../..#../..#../#####/..#../..#../.....",
  "%": "##..#/##.#./...#./..#../.#.../.#.##/#..##",
}

export type PixelGlyph = { x: number; w: number; cells: number[][] }

/** Lays a line of text out on the pixel grid: one cell per lit pixel, one blank column between glyphs, 3 columns for a space. Characters without a glyph fall back to their capital, then to a space. */
export function layoutPixels(text: string) {
  const glyphs: PixelGlyph[] = []
  let x = 0
  for (const ch of text) {
    const g = GLYPHS[ch] || GLYPHS[ch.toUpperCase()]
    if (!g) {
      x += 3
      continue
    }
    const rows = g.split("/")
    const w = Math.max(...rows.map((r) => r.length))
    const cells: number[][] = []
    rows.forEach((r, y) => {
      for (let i = 0; i < r.length; i++) if (r[i] === "#") cells.push([x + i, y])
    })
    glyphs.push({ x, w, cells })
    x += w + 1
  }
  return { width: Math.max(1, x - 1), height: 8, glyphs }
}
// #endregion pixel-font

const ICONS: { [k: string]: string } = {
  spark: "...#.../...#.../..###../#######/..###../...#.../...#...",
  eye: "......./..###../.#...#./#..#..#/.#...#./..###../.......",
  code: ".##.##./.#...#./#.....#/#.....#/#.....#/.#...#./.##.##.",
  chat: "#######/#.....#/#.#.#.#/#.....#/#######/.##..../.#.....",
  phone: ".#####./.#...#./.#...#./.#...#./.#####./.##.##./.#####.",
  rocket: "...#.../..###../..#.#../..###../.#####./#.###.#/..#.#..",
  window: "#######/#.#.#.#/#######/#.....#/#.....#/#.....#/#######",
  bars: "......#/....#.#/....#.#/..#.#.#/..#.#.#/#.#.#.#/#######",
  game: "...#.../...#.../..###../.#####./#######/#.#.#.#/#######",
  bolt: "....##./...##../..##.../.######/...##../..##.../.##....",
  check: "......./......#/.....#./#...#../.#.#.../..#..../.......",
  arrow: "...#.../..###../.#.#.#./#..#..#/...#.../...#.../...#...",
  down: "...#.../...#.../...#.../#..#..#/.#.#.#./..###../...#...",
  clip: "..###../.#...#./.#.#.#./.#.#.#./.#.#.#./.#...#./..###..",
}

// #region app-name
const FILLER = new Set(["a", "an", "the", "app", "application", "for", "that", "with", "build", "make", "me", "my", "i", "want", "need", "please", "to", "of", "and", "simple", "small", "new", "create", "which", "where", "who", "lets", "let"])

/** Names the "built" app from its prompt: the first two meaningful words, capitalised. */
export function appNameFrom(prompt: string) {
  const words = prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w))
  if (!words.length) return "Untitled"
  return words
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
}
// #endregion app-name

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const useIsoLayoutEffect = typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect

function useReducedMotion() {
  const [reduced, setReduced] = React.useState(false)
  useIsoLayoutEffect(() => {
    if (typeof matchMedia !== "function") return
    const mq = matchMedia("(prefers-reduced-motion: reduce)")
    const on = () => setReduced(mq.matches)
    on()
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return reduced
}

function findScroller(el: HTMLElement): HTMLElement | Window {
  let p = el.parentElement
  while (p && p !== document.body && p !== document.documentElement) {
    const s = getComputedStyle(p)
    if (/(auto|scroll|overlay)/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return p
    p = p.parentElement
  }
  return window
}

function scrollToEl(scroller: HTMLElement | Window, el: HTMLElement, smooth: boolean) {
  const behavior = smooth ? "smooth" : "auto"
  if (scroller === window) {
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY, behavior })
  } else {
    const s = scroller as HTMLElement
    s.scrollTo({ top: el.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop, behavior })
  }
}

function money(n: number, currency: string) {
  return currency + Math.round(n).toLocaleString("en-US")
}

/* ------------------------------------------------------------------ */
/* Shader                                                              */
/* ------------------------------------------------------------------ */

const VERT = "attribute vec2 aPos;void main(){gl_Position=vec4(aPos,0.0,1.0);}"

const FRAG = `precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uMix;
uniform vec2 uPtr;
uniform float uPtrOn;
uniform float uReactive;
uniform float uRipple;
uniform float uRippleOn;
uniform vec2 uRipplePos;
uniform vec3 uAccent;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){ float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++){ v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; } return v; }
vec3 spectrum(float x){ return 0.5 + 0.5 * cos(6.28318 * (x + vec3(0.0, 0.33, 0.67))); }

/* Home: a mosaic of soft light, quantised into rounded tiles. */
vec3 mosaic(vec2 frag){
  float cell = max(uRes.y / 30.0, 9.0);
  vec2 id = floor(frag / cell);
  vec2 f = fract(frag / cell);
  vec2 p = (id + 0.5) * cell / uRes.y;
  float ax = uRes.x / uRes.y;
  float t = uTime * 0.07;
  vec2 l1 = vec2(ax * 0.5 + 0.38 * sin(t * 2.1), 0.56 + 0.14 * cos(t * 1.7));
  vec2 l2 = vec2(ax * 0.5 - 0.55 * cos(t * 1.3), 0.2 + 0.1 * sin(t * 2.3));
  vec2 l3 = vec2(ax * 0.5 + 0.62 * cos(t * 0.9 + 2.0), 0.86 + 0.08 * sin(t * 1.1));
  float L = 0.62 * exp(-2.6 * dot(p - l1, p - l1)) + 0.42 * exp(-3.8 * dot(p - l2, p - l2)) + 0.3 * exp(-5.0 * dot(p - l3, p - l3));
  L += uPtrOn * 0.5 * exp(-14.0 * dot(p - uPtr, p - uPtr));
  if (uReactive > 0.5) {
    float cursorGlow = uPtrOn * 0.10 * exp(-24.0 * dot(p - uPtr, p - uPtr));
    L += cursorGlow;
    vec2 rCenter = uRipplePos;
    float rDist = length(p - rCenter);
    float rRad = 0.06 + uRipple * 0.86;
    float rRing = exp(-pow((rDist - rRad) * 12.0, 2.0));
    L += uRippleOn * rRing * 0.11;
  }
  float n = fbm(p * 3.0 + vec2(t * 1.6, -t * 1.1));
  L *= 0.45 + n;
  float h = hash(id);
  L *= 0.8 + 0.28 * sin(uTime * (0.5 + h * 1.4) + h * 40.0);
  L = clamp(L, 0.0, 1.0);
  L = floor(L * 8.0 + h * 0.6) / 8.0;
  vec2 q = abs(f - 0.5);
  float tile = smoothstep(0.47, 0.41, max(q.x, q.y));
  vec3 cool = vec3(0.60, 0.70, 0.86);
  vec3 warm = vec3(0.96, 0.88, 0.78);
  vec3 col = mix(cool, warm, smoothstep(0.25, 0.75, n)) * L * 0.6;
  col = mix(col, uAccent * L * 0.75, 0.2 * L);
  col *= tile * (0.82 + 0.36 * f.y);
  return col + vec3(0.010, 0.010, 0.014);
}

/* Features: diagonal prismatic facets on slate blue. */
vec3 prism(vec2 frag){
  vec2 p = frag / uRes.y;
  float t = uTime * 0.05;
  vec3 col = mix(vec3(0.06, 0.08, 0.13), vec3(0.17, 0.22, 0.31), smoothstep(-0.2, 1.3, p.y + p.x * 0.15));
  float d = dot(p, normalize(vec2(1.0, -0.58)));
  float warp = fbm(vec2(d * 1.2 - t, p.y * 0.8 + t)) * 0.7;
  float bands = d * 2.6 + warp - t * 1.6;
  float s = fract(bands);
  float facet = smoothstep(0.0, 0.03, s) * (1.0 - smoothstep(0.03, 0.6, s));
  vec3 spec = spectrum(bands * 0.31 + p.y * 0.25 + t * 0.5);
  float beam = exp(-pow((d - (0.55 + 0.35 * sin(t * 2.0))) * 2.4, 2.0));
  col += spec * facet * (0.09 + 0.3 * beam);
  col += spec * beam * 0.06;
  float glint = pow(max(0.0, 1.0 - abs(s - 0.02) * 30.0), 3.0) * beam;
  col += vec3(0.9, 0.95, 1.0) * glint * 0.22;
  col += uAccent * 0.03;
  return col;
}

/* Pricing: flowing spectral silk on muted plum. */
vec3 waves(vec2 frag){
  vec2 p = frag / uRes.y;
  float t = uTime * 0.11;
  vec3 col = mix(vec3(0.07, 0.04, 0.08), vec3(0.20, 0.11, 0.19), smoothstep(0.0, 1.1, p.y));
  for (int i = 0; i < 5; i++){
    float fi = float(i);
    float y = 0.52 + (fi - 2.0) * 0.055
      + 0.16 * sin(p.x * (1.5 + fi * 0.3) + t * (1.0 + fi * 0.22) + fi * 1.7)
      + 0.05 * sin(p.x * 3.7 - t * 1.4 + fi * 2.3);
    float dist = abs(p.y - y);
    vec3 c = spectrum(fi * 0.16 + p.x * 0.12 - t * 0.25);
    col += c * (exp(-dist * 42.0) * 0.28 + exp(-dist * 7.0) * 0.05);
  }
  col *= 0.88 + 0.24 * fbm(p * 2.2 + t);
  return col;
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  float m = clamp(uMix, 0.0, 2.0);
  vec3 a; vec3 b = vec3(0.0); float k;
  if (m < 1.0) { k = m; a = mosaic(frag); if (k > 0.001) b = prism(frag); }
  else { k = m - 1.0; a = prism(frag); if (k > 0.001) b = waves(frag); }
  float cell = max(uRes.y / 30.0, 9.0);
  float thr = hash(floor(frag / cell) + 7.0) * 0.65 + (frag.y / uRes.y) * 0.35;
  float w = smoothstep(thr - 0.06, thr + 0.06, k * 1.12 - 0.06);
  vec3 col = mix(a, b, w);
  vec2 uv = frag / uRes;
  float vig = smoothstep(1.25, 0.25, length((uv - 0.5) * vec2(1.0, 1.15)));
  col *= 0.55 + 0.45 * vig;
  col += (hash(frag + fract(uTime)) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

function PixelText({ text, className, maxWidth }: { text: string; className?: string; maxWidth?: number }) {
  const lay = React.useMemo(() => layoutPixels(text), [text])
  const vw = lay.width + 1
  const vh = lay.height + 1
  return (
    <svg
      className={"mpt-ptext" + (className ? " " + className : "")}
      viewBox={"-0.5 -0.5 " + vw + " " + vh}
      aria-hidden="true"
      focusable="false"
      style={{ ["--w" as string]: vw, ["--wmax" as string]: maxWidth || vw, aspectRatio: vw + " / " + vh } as React.CSSProperties}
    >
      {lay.glyphs.map((g, gi) => (
        <g key={gi} className="mpt-glyph">
          {g.cells.map(([x, y], i) => (
            <rect key={i} className="mpt-px" x={x + 0.06} y={y + 0.06} width={0.88} height={0.88} rx={0.16} data-x={x + 0.06} data-y={y + 0.06} />
          ))}
        </g>
      ))}
    </svg>
  )
}

function PixelIcon({ name, className }: { name: string; className?: string }) {
  const rows = (ICONS[name] || ICONS.spark).split("/")
  const cells: number[][] = []
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) if (r[x] === "#") cells.push([x, y])
  })
  return (
    <svg className={"mpt-picon" + (className ? " " + className : "")} viewBox="0 0 7 7" aria-hidden="true" focusable="false">
      {cells.map(([x, y], i) => (
        <rect key={i} x={x + 0.08} y={y + 0.08} width={0.84} height={0.84} rx={0.12} />
      ))}
    </svg>
  )
}

function FMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 34 34" aria-hidden="true" focusable="false">
      <rect width="34" height="34" rx="9" fill="#f4f4f5" />
      <rect x="8.5" y="9.5" width="12.5" height="15" rx="4.25" fill="none" stroke="#0b0b0d" strokeWidth="5" />
      <rect x="25.5" y="24" width="3" height="3" rx=".6" fill="#0b0b0d" />
    </svg>
  )
}

const BUILD_STEPS = ["Reading the client request", "Extracting confirmed details", "Flagging assumptions for approval", "Preparing the deliverables", "Ranking follow-up questions"]

/* ------------------------------------------------------------------ */
/* Template                                                            */
/* ------------------------------------------------------------------ */

export default function MosaicPromptTemplate({
  brand = "Frameloom",
  headline = ["Describe an app", "We'll build it"],
  composerPlaceholder = "Describe your app in a sentence or two...",
  prompts = DEFAULT_PROMPTS,
  platforms = DEFAULT_PLATFORMS,
  models = DEFAULT_MODELS,
  features = DEFAULT_FEATURES,
  featuresTitle = "Built to ship",
  featuresLede = "Everything between a sentence and a working app, without the parts that usually slow it down.",
  plans = DEFAULT_PLANS,
  pricingTitle = "Simple plans",
  pricingLede = "Start free. Upgrade when the ideas start shipping. Prices are illustrative.",
  currency = "$",
  yearlyDiscount = 0.2,
  footerNote = "Made from a sentence.",
  accent = "ice",
  height = "100svh",
  attachmentsEnabled = true,
  onSubmit,
  onGetStarted,
  onPlanSelect,
  enableRefinement = false,
  className,
}: MosaicPromptTemplateProps) {
  const reduced = useReducedMotion()
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const tone = ACCENTS[accent] || ACCENTS.ice

  const rootRef = React.useRef(null as HTMLDivElement | null)
  const skyRef = React.useRef(null as HTMLDivElement | null)
  const cursorRef = React.useRef(null as HTMLDivElement | null)
  const headerRef = React.useRef(null as HTMLElement | null)
  const heroRef = React.useRef(null as HTMLElement | null)
  const featuresRef = React.useRef(null as HTMLElement | null)
  const pricingRef = React.useRef(null as HTMLElement | null)
  const cardRef = React.useRef(null as HTMLFormElement | null)
  const inputRef = React.useRef(null as HTMLTextAreaElement | null)
  const fileRef = React.useRef(null as HTMLInputElement | null)
  const modelBtnRef = React.useRef(null as HTMLButtonElement | null)
  const menuRef = React.useRef(null as HTMLDivElement | null)
  const linksRef = React.useRef(null as HTMLDivElement | null)
  const pillRef = React.useRef(null as HTMLSpanElement | null)
  const priceRefs = React.useRef([] as (HTMLSpanElement | null)[])
  const scrollerRef = React.useRef(null as HTMLElement | Window | null)
  const sheetRef = React.useRef(null as HTMLDivElement | null)
  const mixRef = React.useRef({ a: 0, b: 0, ptr: [0.5, 0.5], ptrOn: 0, rippleAt: -1e9, ripplePos: null as [number, number] | null, dirty: true })
  const prevHeight = React.useRef(0)
  const buildTl = React.useRef(null as gsap.core.Timeline | null)
  const morphTimer = React.useRef(0)
  const tapRippleTimer = React.useRef(0)
  const abortRef = React.useRef(null as AbortController | null)
  const submitControllerRef = React.useRef(null as AbortController | null)
  const currentDraftIdRef = React.useRef(null as string | null)

  const [prompt, setPrompt] = React.useState("")
  const [morphing, setMorphing] = React.useState(false)
  const [tapRipple, setTapRipple] = React.useState(null as { x: number; y: number; key: number } | null)
  const [refined, setRefined] = React.useState(null as RefinedBrief | null)
  const [refineFailed, setRefineFailed] = React.useState(false)
  const [emptyError, setEmptyError] = React.useState(false)
  const [copied, setCopied] = React.useState(false)
  const [copiedClientLink, setCopiedClientLink] = React.useState(false)
  const [phase, setPhase] = React.useState("idle" as "idle" | "building" | "done")
  const [platform, setPlatform] = React.useState(0)
  const [model, setModel] = React.useState(0)
  const [menuOpen, setMenuOpen] = React.useState(false)
  const [files, setFiles] = React.useState([] as string[])
  const [step, setStep] = React.useState(0)
  const [built, setBuilt] = React.useState({ name: "", platform: "", prompt: "" })
  const [brief, setBrief] = React.useState(null as MosaicBrief | null)
  const [savedDrafts, setSavedDrafts] = React.useState([] as SavedBriefDraft[])
  const [draftStorageError, setDraftStorageError] = React.useState("")
  const [draftsLoaded, setDraftsLoaded] = React.useState(false)
  const [draftsExpanded, setDraftsExpanded] = React.useState(false)
  const [checkedCriteria, setCheckedCriteria] = React.useState({} as Record<string, boolean>)
  const [questionTemplates, setQuestionTemplates] = React.useState([] as ReusableQuestionTemplate[])
  const [questionTemplateError, setQuestionTemplateError] = React.useState("")
  const [questionOverrides, setQuestionOverrides] = React.useState({} as Record<string, string>)
  const [templateCategory, setTemplateCategory] = React.useState(QUESTION_CATEGORIES[0].key)
  const [templateText, setTemplateText] = React.useState("")
  const [followUpTone, setFollowUpTone] = React.useState("warm" as "warm" | "professional" | "brief")
  const [followUpMessage, setFollowUpMessage] = React.useState("")
  const [followUpCopied, setFollowUpCopied] = React.useState(false)
  const [submitError, setSubmitError] = React.useState("")
  const [typed, setTyped] = React.useState("")
  const [focused, setFocused] = React.useState(false)
  const [nudge, setNudge] = React.useState(false)
  const [yearly, setYearly] = React.useState(false)
  const [active, setActive] = React.useState("home" as "home" | "features" | "pricing")
  const [sheet, setSheet] = React.useState(false)

  const headWidth = React.useMemo(() => Math.max(...headline.map((l) => layoutPixels(l).width + 1)), [headline])
  const hasPricing = React.useMemo(() => plans.some((p) => typeof p.price === "number"), [plans])
  const briefDetails = React.useMemo(() => analyzeBriefDetails(prompt), [prompt])
  const yearlyPrice = (p: number) => Math.round(p * (1 - yearlyDiscount))
  const completedStepOutputs = React.useMemo(() => {
    if (!brief) return []
    const confirmed = brief.items.filter((item) => item.status === "confirmed")
    const assumptions = brief.items.filter((item) => item.status === "assumption")
    const missing = brief.items.filter((item) => item.status === "missing")
    const formatItems = (items: MosaicBriefItem[]) => items
      .map((item) => `${item.label}: ${item.value || item.evidence_quote || item.question}`)
      .join("\n")

    return [
      brief.source_text,
      confirmed.length ? formatItems(confirmed) : "No details were explicitly confirmed.",
      assumptions.length ? formatItems(assumptions) : "No assumptions need approval.",
      brief.deliverables.map((item) => item.title).join("\n"),
      missing.length ? missing.map((item) => item.question).join("\n") : "No follow-up questions are currently missing.",
    ]
  }, [brief])

  React.useEffect(() => {
    const loaded = loadSavedDrafts()
    const savedQuestions = loadReusableQuestions()
    setSavedDrafts(loaded.drafts)
    setDraftStorageError(loaded.error)
    setQuestionTemplates(savedQuestions.questions)
    setQuestionTemplateError(savedQuestions.error)
    const latest = loaded.drafts[0]
    if (latest) {
      currentDraftIdRef.current = latest.id
      setPrompt(latest.source_text)
      setBrief(latest.brief)
      setCheckedCriteria(Object.fromEntries(latest.checked_criteria.map((key) => [key, true])))
      setQuestionOverrides(latest.question_overrides)
      if (latest.brief) {
        setBuilt({ name: appNameFrom(latest.source_text), platform: "Website", prompt: latest.source_text })
        setStep(BUILD_STEPS.length)
        setPhase("done")
      }
    }
    setDraftsLoaded(true)
  }, [])

  React.useEffect(() => {
    if (!draftsLoaded) return
    try {
      window.localStorage.setItem(SAVED_DRAFTS_KEY, JSON.stringify(savedDrafts))
      setDraftStorageError("")
    } catch {
      setDraftStorageError("Could not save drafts in this browser. Export important briefs for safekeeping.")
    }
  }, [savedDrafts, draftsLoaded])

  React.useEffect(() => {
    if (!draftsLoaded) return
    try {
      window.localStorage.setItem(SAVED_QUESTIONS_KEY, JSON.stringify(questionTemplates))
      setQuestionTemplateError("")
    } catch {
      setQuestionTemplateError("Could not save reusable questions in this browser.")
    }
  }, [questionTemplates, draftsLoaded])

  React.useEffect(() => {
    if (!draftsLoaded || !prompt.trim()) return
    const id = currentDraftIdRef.current || (typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`)
    currentDraftIdRef.current = id
    const draft: SavedBriefDraft = {
      id,
      source_text: prompt,
      updated_at: new Date().toISOString(),
      brief,
      checked_criteria: Object.keys(checkedCriteria).filter((key) => checkedCriteria[key]),
      question_overrides: questionOverrides,
    }
    setSavedDrafts((current) => [draft, ...current.filter((item) => item.id !== id)]
      .sort((left, right) => right.updated_at.localeCompare(left.updated_at))
      .slice(0, 10))
  }, [prompt, brief, checkedCriteria, questionOverrides, draftsLoaded])

  React.useEffect(() => {
    if (!brief?.next_question) {
      setFollowUpMessage("")
      return
    }
    const opening = followUpTone === "professional"
      ? "Hello, I'm finalizing your project brief and need one detail:"
      : followUpTone === "brief"
        ? "Quick question to finish your brief:"
        : "Hi! I'm putting your project brief together and have one quick question:"
    const link = brief.client_url ? `\n\nYou can answer securely here: ${brief.client_url}` : ""
    setFollowUpMessage(`${opening}\n\n${brief.next_question.question}${link}`)
  }, [brief?.id, brief?.next_question?.key, brief?.next_question?.question, brief?.client_url, followUpTone])

  /* ---------- navigation ---------- */

  const go = React.useCallback(
    (where: "home" | "features" | "pricing", focus?: boolean) => {
      setSheet(false)
      const el = where === "home" ? rootRef.current : where === "features" ? featuresRef.current : pricingRef.current
      if (!el) return
      scrollToEl(scrollerRef.current || window, el, !reduced)
      if (focus) window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), reduced ? 0 : 650)
    },
    [reduced],
  )

  const selectExample = (plan: MosaicPlan) => {
    if (onPlanSelect) return onPlanSelect(plan, yearly)
    if (typeof plan.price === "number") return go("home", true)
    const text = plan.blurb
    buildTl.current?.kill()
    setSheet(false)
    setRefineFailed(false)
    setPhase("idle")
    setPrompt(text)
    if (rootRef.current) scrollToEl(scrollerRef.current || window, rootRef.current, !reduced)
    window.setTimeout(() => {
      const input = inputRef.current
      if (!input) return
      input.focus({ preventScroll: true })
      input.setSelectionRange(input.value.length, input.value.length)
    }, reduced ? 0 : 650)
  }

  const getStarted = () => {
    if (onGetStarted) return onGetStarted()
    go("home", true)
  }

  /* ---------- composer ---------- */

  const copyTimer = React.useRef(0)
  React.useEffect(() => () => window.clearTimeout(copyTimer.current), [])

  const copyRefined = async () => {
    if (!refined) return
    const md = formatBriefMarkdown(built.prompt, refined)
    try {
      await navigator.clipboard.writeText(md)
    } catch {
      const ta = document.createElement("textarea")
      ta.value = md
      ta.style.position = "fixed"
      ta.style.opacity = "0"
      document.body.appendChild(ta)
      ta.select()
      document.execCommand("copy")
      ta.remove()
    }
    setCopied(true)
    window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopied(false), 2000)
  }

  const downloadRefined = () => {
    if (!refined) return
    const md = formatBriefMarkdown(built.prompt, refined)
    const slug = (built.name || "brief").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "brief"
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `oneask-${slug}.md`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const openSavedDraft = (draft: SavedBriefDraft) => {
    currentDraftIdRef.current = draft.id
    setPrompt(draft.source_text)
    setBrief(draft.brief)
    setCheckedCriteria(Object.fromEntries(draft.checked_criteria.map((key) => [key, true])))
    setQuestionOverrides(draft.question_overrides)
    setSubmitError("")
    setRefined(null)
    if (draft.brief) {
      setBuilt({ name: appNameFrom(draft.source_text), platform: "Website", prompt: draft.source_text })
      setStep(BUILD_STEPS.length)
      setPhase("done")
    } else {
      setStep(0)
      setPhase("idle")
    }
  }

  const deleteSavedDraft = (id: string) => {
    setSavedDrafts((current) => current.filter((draft) => draft.id !== id))
    if (currentDraftIdRef.current === id) {
      currentDraftIdRef.current = null
      setPrompt("")
      setBrief(null)
      setCheckedCriteria({})
      setPhase("idle")
    }
  }

  const saveReusableQuestion = () => {
    const question = templateText.trim()
    if (!question || question.length > 500) {
      setQuestionTemplateError("Enter a reusable question of 1-500 characters.")
      return
    }
    setQuestionTemplates((current) => [{
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      key: templateCategory,
      question,
    }, ...current].slice(0, 30))
    setTemplateText("")
    setQuestionTemplateError("")
  }

  const selectQuestionTemplate = (category: string, question: string) => {
    setQuestionOverrides((current) => {
      const next = { ...current }
      if (question) next[category] = question
      else delete next[category]
      return next
    })
  }

  const copyFollowUp = async () => {
    try {
      await navigator.clipboard.writeText(followUpMessage)
      setFollowUpCopied(true)
      window.setTimeout(() => setFollowUpCopied(false), 2000)
    } catch {
      setSubmitError("Could not copy the follow-up. Select and copy the message manually.")
    }
  }

  const runRefinement = (text: string) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setRefineFailed(false)
    setEmptyError(false)
    setRefined(null)
    setCopied(false)
    if (cardRef.current) prevHeight.current = cardRef.current.offsetHeight
    const name = appNameFrom(text)
    setBuilt({ name, platform: platforms[platform]?.label || "App", prompt: text })
    setStep(0)
    if (UI_FEATURES.pixelMorph && !reduced) {
      window.clearTimeout(morphTimer.current)
      setMorphing(true)
      morphTimer.current = window.setTimeout(() => setMorphing(false), 760)
    }
    setPhase("building")

    if (!enableRefinement) return

    refinePrompt(text, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return
        if (!onSubmit) buildTl.current?.kill()
        if (cardRef.current) prevHeight.current = Math.max(cardRef.current.offsetHeight, cardRef.current.scrollHeight)
        setBuilt((prev) => ({ ...prev, prompt: res.original }))
        setRefined(res.result)
        if (!onSubmit) {
          setStep(BUILD_STEPS.length)
          setPhase("done")
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        if ((err as { name?: string })?.name === "AbortError") return
        setRefineFailed(true)
        if (!onSubmit) {
          buildTl.current?.kill()
          window.clearTimeout(morphTimer.current)
          setMorphing(false)
          if (cardRef.current) prevHeight.current = Math.max(cardRef.current.offsetHeight, cardRef.current.scrollHeight)
          setPhase("idle")
          window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 30)
        }
      })
  }

  const submit = async (e?: { preventDefault: () => void }) => {
    if (e) e.preventDefault()
    const text = prompt.trim()
    if (!text) {
      setEmptyError(true)
      setNudge(true)
      window.setTimeout(() => setNudge(false), 500)
      inputRef.current?.focus()
      return
    }
    setEmptyError(false)
    setSubmitError("")
    setBrief(null)
    runRefinement(text)
    if (!onSubmit) return

    submitControllerRef.current?.abort()
    const controller = new AbortController()
    submitControllerRef.current = controller
    try {
      const [extracted] = await Promise.all([
        onSubmit({
          prompt: text,
          platform: platforms[platform]?.label || "",
          model: models[model] || "",
          files,
          questionOverrides,
          signal: controller.signal,
        }),
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, BUILD_STEPS.length * (reduced ? 350 : 720) + 100)
        }),
      ])
      if (!controller.signal.aborted) {
        if (cardRef.current) prevHeight.current = Math.max(cardRef.current.offsetHeight, cardRef.current.scrollHeight)
        setStep(BUILD_STEPS.length)
        setCheckedCriteria({})
        setBrief(extracted)
        setPhase("done")
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        abortRef.current?.abort()
        if (cardRef.current) prevHeight.current = Math.max(cardRef.current.offsetHeight, cardRef.current.scrollHeight)
        setSubmitError(error instanceof Error ? error.message : "The brief could not be created. Please try again.")
        setPhase("idle")
        inputRef.current?.focus()
      }
    } finally {
      if (submitControllerRef.current === controller) submitControllerRef.current = null
    }
  }

  const appendMissingDetail = (insertText: string) => {
    const prefix = prompt.length === 0 || /\n$/.test(prompt) ? "" : "\n"
    const next = prompt + prefix + insertText
    setPrompt(next)
    window.setTimeout(() => {
      const input = inputRef.current
      if (!input) return
      input.focus({ preventScroll: true })
      input.setSelectionRange(next.length, next.length)
    }, 0)
  }

  const reset = (keep: boolean) => {
    abortRef.current?.abort()
    abortRef.current = null
    buildTl.current?.kill()
    window.clearTimeout(morphTimer.current)
    submitControllerRef.current?.abort()
    submitControllerRef.current = null
    setMorphing(false)
    setRefineFailed(false)
    setEmptyError(false)
    setBrief(null)
    setSubmitError("")
    if (cardRef.current) prevHeight.current = Math.max(cardRef.current.offsetHeight, cardRef.current.scrollHeight)
    if (!keep) {
      currentDraftIdRef.current = null
      setPrompt("")
      setFiles([])
      setRefined(null)
    }
    setCheckedCriteria({})
    setPhase("idle")
    window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 30)
  }

  const resizeInput = React.useCallback(() => {
    const input = inputRef.current
    if (!input) return

    input.style.height = "auto"
    const maxHeight = Math.min(window.innerHeight * 0.6, 480)
    input.style.height = `${Math.min(input.scrollHeight, maxHeight)}px`
    input.style.overflowY = input.scrollHeight > maxHeight ? "auto" : "hidden"
  }, [])

  useIsoLayoutEffect(() => {
    resizeInput()
  }, [prompt, phase, resizeInput])

  React.useEffect(() => {
    window.addEventListener("resize", resizeInput)
    return () => window.removeEventListener("resize", resizeInput)
  }, [resizeInput])

  // the build log: show each stage before replacing it with the result
  React.useEffect(() => {
    if (phase !== "building") return
    const tl = gsap.timeline()
    BUILD_STEPS.forEach((_, i) => {
      if (enableRefinement && !onSubmit && i === BUILD_STEPS.length - 1) return
      tl.call(() => setStep(i + 1), undefined, (i + 1) * (reduced ? 0.35 : 0.72))
    })
    if (!enableRefinement && !onSubmit) {
      tl.call(
        () => {
          if (cardRef.current) prevHeight.current = cardRef.current.offsetHeight
          setPhase("done")
        },
        undefined,
        "+=0.45",
      )
    }
    buildTl.current = tl
    return () => {
      tl.kill()
    }
  }, [phase, reduced, enableRefinement, onSubmit])

  React.useEffect(() => () => {
    window.clearTimeout(morphTimer.current)
    window.clearTimeout(tapRippleTimer.current)
    abortRef.current?.abort()
    submitControllerRef.current?.abort()
  }, [])

  // the card morphs between its three bodies instead of jumping
  useIsoLayoutEffect(() => {
    const card = cardRef.current
    if (!card || !prevHeight.current) return
    const from = prevHeight.current
    prevHeight.current = 0
    if (reduced) {
      card.style.removeProperty("height")
      return
    }
    const compact = typeof window !== "undefined" && (window.innerWidth <= 760 || (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches))
    const kids = card.querySelectorAll(".mpt-enter")
    const tw = gsap.fromTo(card, { height: from }, { height: card.scrollHeight, duration: compact ? 0.38 : 0.6, ease: "expo.out", clearProps: "height" })
    const tk = gsap.fromTo(
      kids,
      compact ? { opacity: 0, y: 8 } : { opacity: 0, y: 12, filter: "blur(6px)" },
      compact
        ? { opacity: 1, y: 0, duration: 0.35, stagger: 0.03, ease: "power3.out", clearProps: "transform" }
        : { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.55, stagger: 0.05, ease: "power3.out", clearProps: "filter,transform" },
    )
    return () => {
      tw.kill()
      tk.kill()
      card.style.removeProperty("height")
    }
  }, [phase, reduced])

  // the placeholder types the example prompts out (pauses when tab hidden or hero off-screen)
  React.useEffect(() => {
    if (!prompts.length) return
    if (reduced) {
      setTyped(prompts[0])
      return
    }
    let i = 0
    let n = 0
    let back = false
    let id = 0
    let heroVisible = true
    let tabHidden = typeof document !== "undefined" ? document.hidden : false
    const tick = () => {
      id = 0
      if (tabHidden || !heroVisible) return
      const full = prompts[i % prompts.length]
      if (!back) {
        n++
        setTyped(full.slice(0, n))
        if (n >= full.length) {
          back = true
          id = window.setTimeout(tick, 2200)
          return
        }
        id = window.setTimeout(tick, 26 + Math.random() * 40)
      } else {
        n = Math.max(0, n - 3)
        setTyped(full.slice(0, n))
        if (n === 0) {
          back = false
          i++
          id = window.setTimeout(tick, 380)
          return
        }
        id = window.setTimeout(tick, 14)
      }
    }
    const sync = () => {
      if (tabHidden || !heroVisible) {
        window.clearTimeout(id)
        id = 0
      } else if (!id) {
        id = window.setTimeout(tick, 450)
      }
    }
    const onVis = () => {
      tabHidden = document.hidden
      sync()
    }
    const heroEl = heroRef.current
    const io = heroEl
      ? new IntersectionObserver(([e]) => {
          heroVisible = e.isIntersecting
          sync()
        })
      : null
    if (heroEl && io) io.observe(heroEl)
    document.addEventListener("visibilitychange", onVis)
    id = window.setTimeout(tick, 900)
    return () => {
      window.clearTimeout(id)
      io?.disconnect()
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [prompts, reduced])

  // model menu closes on outside press and Escape
  React.useEffect(() => {
    if (!menuOpen) return
    const first = menuRef.current?.querySelector("[role=menuitemradio]") as HTMLElement | null
    first?.focus()
    const down = (e: PointerEvent) => {
      if (menuRef.current?.contains(e.target as Node) || modelBtnRef.current?.contains(e.target as Node)) return
      setMenuOpen(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false)
        modelBtnRef.current?.focus()
      }
    }
    document.addEventListener("pointerdown", down)
    document.addEventListener("keydown", key)
    return () => {
      document.removeEventListener("pointerdown", down)
      document.removeEventListener("keydown", key)
    }
  }, [menuOpen])

  const menuKeys = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
    e.preventDefault()
    const items = Array.from(menuRef.current?.querySelectorAll("[role=menuitemradio]") || []) as HTMLElement[]
    const at = items.indexOf(document.activeElement as HTMLElement)
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus()
  }

  // the glass sheen follows the pointer
  const sheen = (e: React.PointerEvent<HTMLElement>) => {
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    el.style.setProperty("--mx", ((e.clientX - r.left) / r.width) * 100 + "%")
    el.style.setProperty("--my", ((e.clientY - r.top) / r.height) * 100 + "%")
  }

  const tilt = (e: React.PointerEvent<HTMLElement>) => {
    sheen(e)
    if (reduced || e.pointerType !== "mouse") return
    const el = e.currentTarget
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    gsap.to(el, { rotateY: x * 7, rotateX: -y * 7, transformPerspective: 900, duration: 0.5, ease: "power3.out", overwrite: "auto" })
  }
  const untilt = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse") return
    gsap.to(e.currentTarget, { rotateY: 0, rotateX: 0, duration: 0.7, ease: "elastic.out(1,0.6)", overwrite: "auto" })
  }

  const pressCard = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse") return
    sheen(e)
    e.currentTarget.dataset.pressed = "true"
  }

  const releaseCard = (e: React.PointerEvent<HTMLElement>) => {
    delete e.currentTarget.dataset.pressed
  }

  const onRootPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduced || e.pointerType === "mouse" || !e.isPrimary) return
    const target = e.target instanceof Element ? e.target : null
    if (target?.closest("button,a,input,textarea,select,label,form,details,summary,[role='button'],[role='slider'],[role='menu'],[role='radiogroup'],.mpt-composer,.mpt-plan,.mpt-feature,.mpt-sheet,.mpt-local-drafts,.mpt-question-library")) {
      return
    }
    const root = rootRef.current
    const sky = skyRef.current
    if (sky) {
      const sr = sky.getBoundingClientRect()
      if (sr.height > 0) {
        mixRef.current.ripplePos = [(e.clientX - sr.left) / sr.height, (sr.bottom - e.clientY) / sr.height]
        mixRef.current.rippleAt = performance.now()
        mixRef.current.dirty = true
      }
    }
    if (root) {
      const rr = root.getBoundingClientRect()
      setTapRipple({ x: e.clientX - rr.left, y: e.clientY - rr.top, key: Date.now() + Math.random() })
      window.clearTimeout(tapRippleTimer.current)
      tapRippleTimer.current = window.setTimeout(() => setTapRipple(null), 580)
    }
  }

  // the closed menu sheet is out of the tab order
  React.useEffect(() => {
    const el = sheetRef.current
    if (!el) return
    if (sheet) el.removeAttribute("inert")
    else el.setAttribute("inert", "")
  }, [sheet])

  /* ---------- the sky ---------- */

  React.useEffect(() => {
    const sky = skyRef.current
    const root = rootRef.current
    if (!sky || !root) return
    // a fresh canvas per mount: a context lost on unmount is never handed back
    const canvas = document.createElement("canvas")
    canvas.className = "mpt-canvas"
    sky.prepend(canvas)
    const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false, powerPreference: "low-power" })
    if (!gl) {
      root.dataset.sky = "fallback"
      canvas.remove()
      return
    }
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)
      if (!sh) return null
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh)
        return null
      }
      return sh
    }
    const vs = compile(gl.VERTEX_SHADER, VERT)
    const fs = compile(gl.FRAGMENT_SHADER, FRAG)
    const prog = gl.createProgram()
    if (!vs || !fs || !prog) {
      root.dataset.sky = "fallback"
      canvas.remove()
      return
    }
    gl.attachShader(prog, vs)
    gl.attachShader(prog, fs)
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      root.dataset.sky = "fallback"
      canvas.remove()
      return
    }
    gl.useProgram(prog)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, "aPos")
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const U = {
      res: gl.getUniformLocation(prog, "uRes"),
      time: gl.getUniformLocation(prog, "uTime"),
      mix: gl.getUniformLocation(prog, "uMix"),
      ptr: gl.getUniformLocation(prog, "uPtr"),
      ptrOn: gl.getUniformLocation(prog, "uPtrOn"),
      reactive: gl.getUniformLocation(prog, "uReactive"),
      ripple: gl.getUniformLocation(prog, "uRipple"),
      rippleOn: gl.getUniformLocation(prog, "uRippleOn"),
      ripplePos: gl.getUniformLocation(prog, "uRipplePos"),
      accent: gl.getUniformLocation(prog, "uAccent"),
    }
    gl.uniform3f(U.accent, tone.gl[0], tone.gl[1], tone.gl[2])
    root.dataset.sky = "webgl"

    const state = mixRef.current
    const isMobileSky = () => window.innerWidth <= 760 || (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches)
    let w = 0
    let h = 0
    const size = () => {
      const r = sky.getBoundingClientRect()
      const mobile = isMobileSky()
      const scale = mobile ? 0.35 : Math.min(window.devicePixelRatio || 1, 1.25) * 0.5
      w = Math.max(1, Math.round(r.width * scale))
      h = Math.max(1, Math.round(r.height * scale))
      canvas.width = w
      canvas.height = h
      gl.viewport(0, 0, w, h)
      state.dirty = true
    }
    size()
    const ro = new ResizeObserver(size)
    ro.observe(sky)

    let visible = true
    let tabHidden = typeof document !== "undefined" ? document.hidden : false
    let raf = 0
    let disposed = false
    let lastDraw = 0
    const t0 = performance.now()
    let ptrOn = 0

    const stopLoop = () => {
      if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
    }
    const frame = (now: number) => {
      raf = 0
      if (disposed || !visible || tabHidden) return
      const minInterval = isMobileSky() ? 32 : 0
      if (state.dirty || reduced || now - lastDraw >= minInterval) {
        if (!reduced || state.dirty) {
          lastDraw = now
          state.dirty = false
          ptrOn += (state.ptrOn - ptrOn) * 0.08
          const rAge = (now - state.rippleAt) / 1100
          const rActive = !reduced && rAge >= 0 && rAge < 1 && (UI_FEATURES.reactiveMosaic || state.ripplePos !== null)
          if (!rActive && state.ripplePos) state.ripplePos = null
          const rPos = state.ripplePos || [(w / Math.max(1, h)) * 0.5, 0.36]
          gl.uniform2f(U.res, w, h)
          gl.uniform1f(U.time, reduced ? 12.0 : (now - t0) / 1000)
          gl.uniform1f(U.mix, state.a + state.b)
          gl.uniform2f(U.ptr, state.ptr[0], state.ptr[1])
          gl.uniform1f(U.ptrOn, reduced ? 0 : ptrOn)
          gl.uniform1f(U.reactive, (UI_FEATURES.reactiveMosaic || rActive) && !reduced ? 1 : 0)
          gl.uniform1f(U.ripple, rActive ? rAge : 0)
          gl.uniform1f(U.rippleOn, rActive ? Math.sin(rAge * Math.PI) * (1 - rAge) : 0)
          gl.uniform2f(U.ripplePos, rPos[0], rPos[1])
          gl.drawArrays(gl.TRIANGLES, 0, 3)
        }
      }
      if (!reduced) raf = requestAnimationFrame(frame)
    }
    const startLoop = () => {
      if (!disposed && visible && !tabHidden && !raf) raf = requestAnimationFrame(frame)
    }
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible && !tabHidden) {
        state.dirty = true
        startLoop()
      } else {
        stopLoop()
      }
    })
    io.observe(root)
    const onVis = () => {
      tabHidden = document.hidden
      if (!tabHidden && visible) {
        state.dirty = true
        startLoop()
      } else {
        stopLoop()
      }
    }
    document.addEventListener("visibilitychange", onVis)
    startLoop()

    let skyTouchId: number | null = null
    const setSkyPtr = (e: PointerEvent) => {
      const r = sky.getBoundingClientRect()
      if (r.height <= 0) return
      state.ptr = [(e.clientX - r.left) / r.height, (r.bottom - e.clientY) / r.height]
      state.ptrOn = 1
    }
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return
      skyTouchId = e.pointerId
      setSkyPtr(e)
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerId !== skyTouchId) return
      setSkyPtr(e)
    }
    const lift = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && (skyTouchId === null || e.pointerId === skyTouchId)) {
        skyTouchId = null
        state.ptrOn = 0
      }
    }
    const leave = () => {
      skyTouchId = null
      state.ptrOn = 0
    }
    root.addEventListener("pointerdown", down, { passive: true })
    root.addEventListener("pointermove", move, { passive: true })
    root.addEventListener("pointerleave", leave)
    window.addEventListener("pointerup", lift, { passive: true })
    window.addEventListener("pointercancel", lift, { passive: true })

    return () => {
      disposed = true
      stopLoop()
      ro.disconnect()
      io.disconnect()
      document.removeEventListener("visibilitychange", onVis)
      root.removeEventListener("pointerdown", down)
      root.removeEventListener("pointermove", move)
      root.removeEventListener("pointerleave", leave)
      window.removeEventListener("pointerup", lift)
      window.removeEventListener("pointercancel", lift)
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
      gl.getExtension("WEBGL_lose_context")?.loseContext()
      canvas.remove()
    }
  }, [reduced, tone])

  React.useEffect(() => {
    const root = rootRef.current
    const cursor = cursorRef.current
    if (!root || !cursor || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return

    const hide = () => {
      cursor.dataset.visible = "false"
      root.removeAttribute("data-cursor-active")
    }
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") {
        hide()
        return
      }

      cursor.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`
      cursor.dataset.visible = "true"
      root.dataset.cursorActive = "true"
      const target = event.target instanceof Element ? event.target : null
      cursor.dataset.interactive = target?.closest("a,button,input,textarea,[role='button'],[role='slider']") ? "true" : "false"
    }
    const press = () => {
      cursor.dataset.pressed = "true"
    }
    const release = () => {
      cursor.dataset.pressed = "false"
    }

    root.addEventListener("pointermove", move)
    root.addEventListener("pointerleave", hide)
    root.addEventListener("pointerdown", press)
    window.addEventListener("pointerup", release)
    return () => {
      root.removeEventListener("pointermove", move)
      root.removeEventListener("pointerleave", hide)
      root.removeEventListener("pointerdown", press)
      window.removeEventListener("pointerup", release)
    }
  }, [])

  /* ---------- choreography ---------- */

  useIsoLayoutEffect(() => {
    const root = rootRef.current
    const hero = heroRef.current
    const featuresEl = featuresRef.current
    const pricingEl = pricingRef.current
    if (!root || !hero || !featuresEl || !pricingEl) return
    gsap.registerPlugin(ScrollTrigger)
    const scroller = findScroller(root)
    scrollerRef.current = scroller
    const R = reduced
    const state = mixRef.current

    const ctx = gsap.context((self) => {
      const q = gsap.utils.selector(root)

      // the sky re-tiles into the next section's shader as it arrives
      ScrollTrigger.create({
        trigger: pricingEl,
        scroller,
        start: "top 85%",
        end: "top 20%",
        scrub: R ? false : 0.6,
        onUpdate: (st) => {
          state.a = st.progress
          state.dirty = true
        },
      })
      ScrollTrigger.create({
        trigger: featuresEl,
        scroller,
        start: "top 85%",
        end: "top 20%",
        scrub: R ? false : 0.6,
        onUpdate: (st) => {
          state.b = st.progress
          state.dirty = true
        },
      })

      // the header gains its glass once the page moves
      ScrollTrigger.create({
        trigger: root,
        scroller,
        start: "top+=12 top",
        end: "bottom top",
        toggleClass: { targets: headerRef.current as Element, className: "is-scrolled" },
      })

      // the nav knows where you are
      const mark = (name: "home" | "features" | "pricing", el: Element) =>
        ScrollTrigger.create({
          trigger: el,
          scroller,
          start: "top 55%",
          end: "bottom 55%",
          onToggle: (st) => {
            if (st.isActive) setActive(name)
          },
        })
      mark("home", hero)
      mark("pricing", pricingEl)
      mark("features", featuresEl)

      const heroPx = q(".mpt-hero .mpt-px") as Element[]
      const heroGlyphs = q(".mpt-hero .mpt-glyph") as Element[]
      const compact = window.innerWidth <= 760 || (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches)

      if (!R && compact) {
        // lightweight mobile choreography: animate glyph groups + pure transform/opacity (no per-pixel SVG or blur filters)
        const intro = gsap.timeline({ defaults: { ease: "power3.out" } })
        intro
          .fromTo(heroGlyphs, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.7, stagger: { amount: 0.28, from: "start" }, clearProps: "transform" })
          .fromTo(q(".mpt-composer"), { y: 20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.65, clearProps: "transform" }, 0.2)
          .fromTo(q(".mpt-cue .mpt-picon, .mpt-brand, .mpt-burger"), { opacity: 0 }, { opacity: 1, duration: 0.55 }, 0.15)

        const out = gsap.timeline({
          scrollTrigger: { trigger: hero, scroller, start: "top top", end: "bottom top", scrub: 0.5 },
        })
        out.to(q(".mpt-composer-wrap, .mpt-cue"), { y: -36, opacity: 0, ease: "power1.in" }, 0)

        const fadeUp = (targets: Element[], trigger: Element) =>
          gsap.fromTo(
            targets,
            { y: 20, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.55, stagger: 0.06, ease: "power3.out", clearProps: "transform", scrollTrigger: { trigger, scroller, start: "top 86%", toggleActions: "play none none none" } },
          )
        fadeUp(q(".mpt-pricing .mpt-sec-head") as Element[], pricingEl)
        fadeUp(q(".mpt-plan") as Element[], q(".mpt-plans")[0])
        fadeUp(q(".mpt-features .mpt-sec-head") as Element[], featuresEl)
        fadeUp(q(".mpt-feature") as Element[], q(".mpt-features-grid")[0])
      } else if (!R) {
        // intro: the pixels fly in from everywhere and assemble the headline
        const intro = gsap.timeline({ defaults: { ease: "expo.out" } })
        intro
          .fromTo(
            heroPx,
            {
              x: () => gsap.utils.random(-40, 40),
              y: () => gsap.utils.random(-26, 26),
              scale: () => gsap.utils.random(0, 2.4),
              opacity: 0,
            },
            { x: 0, y: 0, scale: 1, opacity: 1, duration: 1.5, stagger: { amount: 0.75, from: "random" } },
          )
          .fromTo(
            q(".mpt-composer"),
            { y: 40, opacity: 0, scale: 0.96, filter: "blur(10px)" },
            { y: 0, opacity: 1, scale: 1, filter: "blur(0px)", duration: 1.1, clearProps: "filter,transform" },
            0.55,
          )
          .fromTo(q(".mpt-hint, .mpt-cue .mpt-picon"), { opacity: 0 }, { opacity: 1, duration: 0.9, stagger: 0.12 }, 1.0)
          .fromTo(q(".mpt-brand, .mpt-bar > .mpt-cta, .mpt-burger"), { opacity: 0, y: -14 }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.06, clearProps: "transform" }, 0.2)
          .fromTo(q(".mpt-links"), { opacity: 0 }, { opacity: 1, duration: 0.8 }, 0.3)

        // leaving the hero: glyphs scatter upward one by one, the composer sinks back
        const out = gsap.timeline({
          scrollTrigger: { trigger: hero, scroller, start: "top top", end: "bottom top", scrub: 0.8 },
        })
        out
          .to(heroGlyphs, {
            y: () => gsap.utils.random(-14, -4),
            x: () => gsap.utils.random(-3, 3),
            rotation: () => gsap.utils.random(-30, 30),
            opacity: 0,
            transformOrigin: "50% 50%",
            stagger: { amount: 0.5, from: "random" },
            ease: "power2.in",
          })
          .to(q(".mpt-composer-wrap"), { y: -80, scale: 0.92, opacity: 0, ease: "power2.in" }, 0.15)
          .to(q(".mpt-cue"), { opacity: 0, y: 20 }, 0)

        // a few pixels catch the accent now and then
        const shimmer = () => {
          const lit = gsap.utils.shuffle(heroPx.slice()).slice(0, 7)
          lit.forEach((el, i) => {
            gsap.delayedCall(i * 0.09, () => el.classList.add("is-lit"))
            gsap.delayedCall(0.9 + i * 0.09, () => el.classList.remove("is-lit"))
          })
          gsap.delayedCall(gsap.utils.random(1.8, 3.2), shimmer)
        }
        gsap.delayedCall(2.4, shimmer)

        // section headings assemble from their pixels when reached
        ;(q(".mpt-sec-title") as Element[]).forEach((svg) => {
          gsap.fromTo(svg.querySelectorAll(".mpt-px"), {
            x: () => gsap.utils.random(-14, 14),
            y: () => gsap.utils.random(-10, 10),
            opacity: 0,
            scale: 0,
          }, {
            x: 0,
            y: 0,
            opacity: 1,
            scale: 1,
            duration: 1.1,
            ease: "expo.out",
            stagger: { amount: 0.5, from: "random" },
            scrollTrigger: { trigger: svg, scroller, start: "top 85%", toggleActions: "play none none reverse" },
          })
        })
        const lift = (targets: Element[], trigger: Element) =>
          gsap.fromTo(
            targets,
            { y: 18, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.8, stagger: 0.08, ease: "power3.out", scrollTrigger: { trigger, scroller, start: "top 75%", toggleActions: "play none none reverse" } },
          )
        lift(q(".mpt-features .mpt-kicker, .mpt-features .mpt-lede") as Element[], featuresEl)
        lift(q(".mpt-pricing .mpt-kicker, .mpt-pricing .mpt-lede, .mpt-pricing .mpt-cycle") as Element[], pricingEl)

        // features drop into place, staggered, like tiles falling into a grid
        gsap.fromTo(q(".mpt-feature"), {
          y: -70,
          rotateX: 24,
          transformPerspective: 900,
          transformOrigin: "50% 0%",
          opacity: 0,
        }, {
          y: 0,
          rotateX: 0,
          opacity: 1,
          duration: 1,
          ease: "back.out(1.4)",
          stagger: { each: 0.09, grid: "auto", from: "start" },
          clearProps: "transform",
          scrollTrigger: { trigger: q(".mpt-features-grid")[0], scroller, start: "top 82%", toggleActions: "play none none reverse" },
        })

        // plans rise and unfold, the featured one last and largest
        gsap.fromTo(q(".mpt-plan"), { y: 90, scale: 0.9, opacity: 0 }, {
          y: 0,
          scale: 1,
          opacity: 1,
          duration: 1.1,
          ease: "expo.out",
          stagger: (i: number, el: Element) => ((el as HTMLElement).dataset.featured ? 0.28 : i * 0.08),
          clearProps: "transform",
          scrollTrigger: { trigger: q(".mpt-plans")[0], scroller, start: "top 82%", toggleActions: "play none none reverse" },
        })

        // the footer wordmark gathers its pixels as you reach the end
        const foot = q(".mpt-foot-mark .mpt-px") as Element[]
        if (foot.length) {
          gsap.fromTo(
            foot,
            { x: () => gsap.utils.random(-30, 30), y: () => gsap.utils.random(-6, 30), opacity: 0, scale: 0.2 },
            {
              x: 0,
              y: 0,
              opacity: 1,
              scale: 1,
              ease: "none",
              stagger: { amount: 0.6, from: "random" },
              scrollTrigger: { trigger: q(".mpt-foot")[0], scroller, start: "top bottom", end: "bottom bottom", scrub: 0.6 },
            },
          )
        }
      }

      if (!R) {
        // pause GSAP background timelines cleanly when tab is hidden
        const onGsapVis = () => {
          if (document.hidden) gsap.globalTimeline.pause()
          else gsap.globalTimeline.resume()
        }
        document.addEventListener("visibilitychange", onGsapVis)

        // the headline's pixels step aside from the pointer (hover on mouse, tap & drag on touch)
        const svgs = q(".mpt-h1 .mpt-ptext") as unknown as SVGSVGElement[]
        const pts = svgs.map((svg) =>
          (Array.from(svg.querySelectorAll(".mpt-px")) as SVGRectElement[]).map((el) => ({ el, x: +(el.dataset.x || 0), y: +(el.dataset.y || 0), off: false })),
        )
        let pending = 0
        let last = { x: -1e4, y: -1e4 }
        let touchId: number | null = null
        const RADIUS = compact ? 2.8 : 3.4
        const repel = () => {
          pending = 0
          svgs.forEach((svg, si) => {
            const r = svg.getBoundingClientRect()
            const unit = r.width / (svg.viewBox.baseVal.width || 1)
            const ux = (last.x - r.left) / unit - 0.5
            const uy = (last.y - r.top) / unit - 0.5
            pts[si].forEach((p) => {
              const dx = p.x + 0.44 - ux
              const dy = p.y + 0.44 - uy
              const d = Math.hypot(dx, dy)
              if (d < RADIUS) {
                const push = (1 - d / RADIUS) * (compact ? 1.35 : 1.5)
                const nx = d ? dx / d : 0
                const ny = d ? dy / d : -1
                p.off = true
                gsap.to(p.el, {
                  attr: { x: p.x + nx * push, y: p.y + ny * push },
                  duration: compact ? 0.25 : 0.35,
                  ease: compact ? "power2.out" : "power3.out",
                  overwrite: "auto",
                })
              } else if (p.off) {
                p.off = false
                gsap.to(p.el, {
                  attr: { x: p.x, y: p.y },
                  duration: compact ? 0.55 : 0.9,
                  ease: compact ? "power3.out" : "elastic.out(1,0.45)",
                  overwrite: "auto",
                })
              }
            })
          })
        }
        const onMove = (e: PointerEvent) => {
          if (e.pointerType !== "mouse" && e.pointerId !== touchId) return
          last = { x: e.clientX, y: e.clientY }
          if (!pending) pending = requestAnimationFrame(repel)
        }
        const onDown = (e: PointerEvent) => {
          if (e.pointerType === "mouse") return
          touchId = e.pointerId
          last = { x: e.clientX, y: e.clientY }
          if (!pending) pending = requestAnimationFrame(repel)
        }
        const onLift = (e: PointerEvent) => {
          if (e.pointerType === "mouse") return
          if (touchId !== null && e.pointerId !== touchId) return
          touchId = null
          last = { x: -1e4, y: -1e4 }
          if (!pending) pending = requestAnimationFrame(repel)
        }
        const onLeave = (e: PointerEvent) => {
          if (e.pointerType !== "mouse") return
          last = { x: -1e4, y: -1e4 }
          if (!pending) pending = requestAnimationFrame(repel)
        }
        const h1 = q(".mpt-h1")[0] as HTMLElement | undefined
        h1?.addEventListener("pointermove", onMove, { passive: true })
        h1?.addEventListener("pointerdown", onDown, { passive: true })
        h1?.addEventListener("pointerleave", onLeave)
        h1?.addEventListener("pointercancel", onLift, { passive: true })
        window.addEventListener("pointerup", onLift, { passive: true })
        window.addEventListener("pointercancel", onLift, { passive: true })
        self.add(() => () => {
          cancelAnimationFrame(pending)
          document.removeEventListener("visibilitychange", onGsapVis)
          gsap.globalTimeline.resume()
          h1?.removeEventListener("pointermove", onMove)
          h1?.removeEventListener("pointerdown", onDown)
          h1?.removeEventListener("pointerleave", onLeave)
          h1?.removeEventListener("pointercancel", onLift)
          window.removeEventListener("pointerup", onLift)
          window.removeEventListener("pointercancel", onLift)
        })
      }
    }, root)

    // late layout (fonts, images in an installer's page) re-measures the triggers
    let t = 0
    const ro = new ResizeObserver(() => {
      window.clearTimeout(t)
      t = window.setTimeout(() => ScrollTrigger.refresh(), 120)
    })
    ro.observe(root)

    return () => {
      window.clearTimeout(t)
      ro.disconnect()
      ctx.revert()
    }
  }, [reduced, features.length, plans.length, headline.join("|")])

  // the nav pill slides to the active link
  useIsoLayoutEffect(() => {
    const links = linksRef.current
    const pill = pillRef.current
    if (!links || !pill) return
    const place = () => {
      const a = links.querySelector('[data-nav="' + active + '"]') as HTMLElement | null
      if (!a) {
        pill.style.opacity = "0"
        return
      }
      pill.style.opacity = "1"
      pill.style.width = a.offsetWidth + "px"
      pill.style.transform = "translateX(" + a.offsetLeft + "px)"
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(links)
    return () => ro.disconnect()
  }, [active])

  // prices count to their new value when the billing cycle changes
  const firstCycle = React.useRef(true)
  React.useEffect(() => {
    if (firstCycle.current) {
      firstCycle.current = false
      return
    }
    const tweens = plans.map((p, i) => {
      const el = priceRefs.current[i]
      if (!el || typeof p.price !== "number") return null
      const to = yearly ? yearlyPrice(p.price) : p.price
      const from = yearly ? p.price : yearlyPrice(p.price)
      if (reduced) {
        el.textContent = money(to, currency)
        return null
      }
      const o = { v: from }
      return gsap.to(o, {
        v: to,
        duration: 0.7,
        ease: "power3.out",
        onUpdate: () => {
          el.textContent = money(o.v, currency)
        },
      })
    })
    return () => tweens.forEach((t) => t?.kill())
  }, [yearly])

  /* ---------- render ---------- */

  const rootStyle = {
    "--mpt-h": height,
    "--mpt-a1": tone.a1,
    "--mpt-a2": tone.a2,
    "--mpt-a3": tone.a3,
    "--mpt-glow": tone.glow,
    "--mpt-ink": tone.ink,
  } as React.CSSProperties

  const navLinks = (
    <>
      <button type="button" className="mpt-link" data-nav="pricing" aria-current={active === "pricing" ? "true" : undefined} onClick={() => go("pricing")}>
        Examples
      </button>
      <button type="button" className="mpt-link" data-nav="features" aria-current={active === "features" ? "true" : undefined} onClick={() => go("features")}>
        Features
      </button>
    </>
  )

  const empty = !prompt
  const ids = { h1: uid + "-h1", input: uid + "-input", menu: uid + "-menu", feat: uid + "-feat", price: uid + "-price", sheet: uid + "-sheet" }

  return (
    <div ref={rootRef} className={"mpt-root" + (className ? " " + className : "")} style={rootStyle} data-motion={reduced ? "reduced" : "full"} onPointerDown={onRootPointerDown}>
      <style>{MPT_CSS}</style>

      <div ref={cursorRef} className="mpt-cursor" aria-hidden="true">
        <svg className="mpt-cursor-arrow" viewBox="0 0 32 40" focusable="false">
          <path
            className="mpt-cursor-outline"
            d="M2 2 2 29 9.5 21.5 15.5 35 21 32.5 14.8 19.8 26 19Z"
          />
          <path className="mpt-cursor-detail" d="M5 7v16l4.3-4.2" />
          <rect className="mpt-cursor-pixel" x="22" y="24" width="3" height="3" />
          <rect className="mpt-cursor-pixel" x="25" y="28" width="2" height="2" />
        </svg>
      </div>
      <div ref={skyRef} className="mpt-sky" aria-hidden="true">
        <div className="mpt-grain" />
      </div>
      {tapRipple && !reduced && (
        <span
          key={tapRipple.key}
          className="mpt-tap-ripple"
          style={{ left: tapRipple.x + "px", top: tapRipple.y + "px" }}
          aria-hidden="true"
        />
      )}

      <header ref={headerRef} className="mpt-header">
        <div className="mpt-bar">
          <button type="button" className="mpt-brand" onClick={getStarted} aria-label={brand + ", home"}>
            <FMark className="mpt-mark" />
            <span>{brand}</span>
          </button>
          <nav className="mpt-links" ref={linksRef} aria-label="Sections">
            <span ref={pillRef} className="mpt-pill" aria-hidden="true" />
            {navLinks}
          </nav>
          <button type="button" className="mpt-cta" onClick={getStarted}>
            <span>Start a brief</span>
          </button>
          <button
            type="button"
            className="mpt-burger"
            aria-expanded={sheet}
            aria-controls={ids.sheet}
            aria-label={sheet ? "Close menu" : "Open menu"}
            onClick={() => setSheet((s) => !s)}
          >
            <span />
            <span />
          </button>
        </div>
        <div ref={sheetRef} id={ids.sheet} className="mpt-sheet" data-open={sheet ? "true" : "false"}>
          <div className="mpt-sheet-inner">
            <div className="mpt-sheet-panel">
              {navLinks}
              <button type="button" className="mpt-cta mpt-cta-wide" onClick={getStarted}>
                <span>Start a brief</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <main>
        <section ref={heroRef} className="mpt-hero" aria-labelledby={ids.h1}>
          <h1 id={ids.h1} className="mpt-h1" aria-label={headline.join(" ")}>
            <span className="mpt-sr">{headline.join(". ")}</span>
            {headline.map((line, i) => (
              <PixelText key={i} text={line} maxWidth={headWidth} />
            ))}
          </h1>

          {(savedDrafts.length > 0 || draftStorageError) && (
            <section className="mpt-local-drafts" aria-label="Saved drafts">
              <div className="mpt-local-drafts-head">
                <button type="button" className="mpt-local-drafts-toggle" aria-expanded={draftsExpanded}
                  onClick={() => setDraftsExpanded((expanded) => !expanded)}>
                  Saved drafts on this device ({savedDrafts.length})
                </button>
                <span>Autosaved locally</span>
              </div>
              {draftStorageError && <p className="mpt-local-drafts-error" role="alert">{draftStorageError}</p>}
              {draftsExpanded && savedDrafts.length > 0 && (
                <ul className="mpt-local-drafts-list">
                  {savedDrafts.map((draft) => (
                    <li key={draft.id}>
                      <button type="button" className="mpt-local-draft-open" onClick={() => openSavedDraft(draft)}>
                        <strong>{appNameFrom(draft.source_text)}</strong>
                        <small>{draft.brief ? "Brief saved" : "Request draft"} · {new Date(draft.updated_at).toLocaleString()}</small>
                      </button>
                      <button type="button" className="mpt-local-draft-delete" aria-label={`Delete ${appNameFrom(draft.source_text)} draft`}
                        onClick={() => deleteSavedDraft(draft.id)}>Delete</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <details className="mpt-question-library">
            <summary>Reusable client questions ({questionTemplates.length})</summary>
            <p>Save questions on this device and choose one to replace a topic’s default question in future briefs.</p>
            <label>
              Topic
              <select value={templateCategory} onChange={(event) => setTemplateCategory(event.target.value)}>
                {QUESTION_CATEGORIES.map((category) => (
                  <option key={category.key} value={category.key}>{category.label}</option>
                ))}
              </select>
            </label>
            <label>
              Question to use for this topic
              <select value={questionOverrides[templateCategory] || ""}
                onChange={(event) => selectQuestionTemplate(templateCategory, event.target.value)}>
                <option value="">Use OneAsk's default question</option>
                {questionTemplates.filter((item) => item.key === templateCategory).map((item) => (
                  <option key={item.id} value={item.question}>{item.question}</option>
                ))}
              </select>
            </label>
            <label>
              Save a reusable question
              <textarea rows={2} maxLength={500} value={templateText}
                onChange={(event) => setTemplateText(event.target.value)}
                placeholder="Write a clear question for the client" />
            </label>
            <button type="button" className="mpt-question-save" onClick={saveReusableQuestion}>Save question</button>
            {questionTemplateError && <p className="mpt-local-drafts-error" role="alert">{questionTemplateError}</p>}
            {questionTemplates.length > 0 && (
              <ul className="mpt-question-list">
                {questionTemplates.map((item) => (
                  <li key={item.id}>
                    <span><strong>{QUESTION_CATEGORIES.find((category) => category.key === item.key)?.label}:</strong> {item.question}</span>
                    <span className="mpt-question-actions">
                      <button type="button" onClick={() => selectQuestionTemplate(item.key, item.question)}>Use</button>
                      <button type="button" aria-label={`Delete reusable question: ${item.question}`}
                        onClick={() => setQuestionTemplates((current) => current.filter((entry) => entry.id !== item.id))}>Delete</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </details>

          <div className="mpt-composer-wrap">
            <form
              ref={cardRef}
              className="mpt-composer"
              data-phase={phase}
              data-nudge={nudge ? "true" : "false"}
              onSubmit={submit}
              onPointerMove={sheen}
              onPointerDown={pressCard}
              onPointerUp={releaseCard}
              onPointerCancel={releaseCard}
              onPointerLeave={releaseCard}
              aria-label="Describe your project"
            >
              <span className="mpt-sheen" aria-hidden="true" />
              {UI_FEATURES.pixelMorph && morphing && (() => {
                const mobileMorph = typeof window !== "undefined" && (window.innerWidth <= 760 || (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches))
                const cols = mobileMorph ? 8 : 16
                const count = cols * 3
                return (
                <span className="mpt-morph" data-compact={mobileMorph ? "true" : undefined} aria-hidden="true">
                  {Array.from({ length: count }).map((_, i) => {
                    const col = i % cols
                    const row = Math.floor(i / cols)
                    const seed = (i * 37 + 13) % 100
                    const dx = ((col - (cols - 1) / 2) * (mobileMorph ? 5.5 : 3.5) + (seed % 11) - 5).toFixed(1)
                    const dy = ((row - 1) * 14 + ((seed * 7) % 15) - 7).toFixed(1)
                    const delay = ((col * 12 + row * 24) % 140)
                    return (
                      <i
                        key={i}
                        data-tone={i % 4}
                        style={{
                          ["--dx" as string]: `${dx}px`,
                          ["--dy" as string]: `${dy}px`,
                          ["--dl" as string]: `${delay}ms`,
                        } as React.CSSProperties}
                      />
                    )
                  })}
                </span>
                )
              })()}
              {phase === "idle" && (
                <>
                  <div className="mpt-field mpt-enter">
                    <label htmlFor={ids.input} className="mpt-sr">
                      Describe the app you want
                    </label>
                    <textarea
                      ref={inputRef}
                      id={ids.input}
                      className="mpt-input"
                      rows={2}
                      value={prompt}
                      onChange={(e) => {
                        setPrompt(e.target.value)
                        if (emptyError) setEmptyError(false)
                        if (refineFailed) setRefineFailed(false)
                        setSubmitError("")
                        if (UI_FEATURES.reactiveMosaic && !reduced) mixRef.current.rippleAt = performance.now()
                      }}
                      onFocus={() => setFocused(true)}
                      onBlur={() => setFocused(false)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e)
                      }}
                    />
                    {empty && (
                      <span className="mpt-ph" aria-hidden="true">
                        {focused ? composerPlaceholder : typed}
                        {!focused && <i className="mpt-caret" />}
                      </span>
                    )}
                  </div>
                  {files.length > 0 && (
                    <ul className="mpt-files mpt-enter" aria-label="Attached files">
                      {files.map((f, i) => (
                        <li key={f + i} className="mpt-file">
                          <PixelIcon name="clip" />
                          <span>{f}</span>
                          <button type="button" aria-label={"Remove " + f} onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))}>
                            x
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mpt-tools mpt-enter">
                    {platforms.length > 0 && (
                      <div className="mpt-chips" role="radiogroup" aria-label="What are you building?">
                        {platforms.map((p, i) => (
                          <button
                            key={p.label}
                            type="button"
                            role="radio"
                            aria-checked={platform === i}
                            className="mpt-chip"
                            onClick={() => setPlatform(i)}
                          >
                            <PixelIcon name={p.icon} />
                            <span>{p.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="mpt-right">
                      {models.length > 0 && (
                        <div className="mpt-model-wrap">
                          <button
                            ref={modelBtnRef}
                            type="button"
                            className="mpt-model"
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                            aria-controls={ids.menu}
                            onClick={() => setMenuOpen((o) => !o)}
                          >
                            <PixelIcon name="bolt" />
                            <span>{models[model]}</span>
                            <svg className="mpt-chev" viewBox="0 0 10 6" aria-hidden="true">
                              <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </button>
                          {menuOpen && (
                            <div ref={menuRef} id={ids.menu} className="mpt-menu" role="menu" aria-label="Model" onKeyDown={menuKeys}>
                              {models.map((m, i) => (
                                <button
                                  key={m}
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={model === i}
                                  className="mpt-menu-item"
                                  onClick={() => {
                                    setModel(i)
                                    setMenuOpen(false)
                                    modelBtnRef.current?.focus()
                                  }}
                                >
                                  <span>{m}</span>
                                  <small>{i === 0 ? "Fastest drafts" : i === models.length - 1 ? "Most careful" : "Balanced"}</small>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                      {attachmentsEnabled && (
                        <>
                          <button type="button" className="mpt-attach" aria-label="Attach a sketch or screenshot" onClick={() => fileRef.current?.click()}>
                            <svg viewBox="0 0 20 20" aria-hidden="true">
                              <path
                                d="M13.5 6.5l-5.8 5.8a1.6 1.6 0 002.3 2.3l6-6a3.2 3.2 0 00-4.5-4.5l-6.2 6.2a4.8 4.8 0 006.8 6.8l5.3-5.3"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </button>
                          <input
                            ref={fileRef}
                            type="file"
                            multiple
                            accept="image/*,.pdf,.fig,.sketch"
                            aria-label="Attach a sketch or screenshot"
                            className="mpt-sr"
                            tabIndex={-1}
                            onChange={(e) => {
                              const list = Array.from(e.target.files || []).map((f) => f.name)
                              if (list.length) setFiles((fs) => fs.concat(list).slice(0, 4))
                              e.target.value = ""
                            }}
                          />
                        </>
                      )}
                      <button type="submit" className="mpt-send" aria-label="Extract brief" data-ready={empty ? "false" : "true"}>
                        <PixelIcon name="arrow" />
                      </button>
                    </div>
                  </div>
                </>
              )}

              {phase === "building" && (
                <div className="mpt-build" role="status" aria-live="polite">
                  <div className="mpt-build-head mpt-enter">
                    <span className="mpt-build-title">Building the brief for {built.name}</span>
                    <span className="mpt-build-pct">{Math.round((step / BUILD_STEPS.length) * 100)}%</span>
                  </div>
                  <div className="mpt-progress mpt-enter" aria-hidden="true">
                    <span style={{ transform: "scaleX(" + step / BUILD_STEPS.length + ")" }} />
                  </div>
                  <ol className="mpt-steps">
                    {BUILD_STEPS.map((s, i) => (
                      <li key={s} className="mpt-step mpt-enter" data-state={i < step ? "done" : i === step ? "active" : "todo"}>
                        <span className="mpt-step-mark" aria-hidden="true">
                          {i < step ? <PixelIcon name="check" /> : <i />}
                        </span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ol>
                  <div className="mpt-build-foot mpt-enter">
                    <button type="button" className="mpt-ghost" onClick={() => reset(true)}>
                      Stop
                    </button>
                  </div>
                </div>
              )}

              {phase === "done" && (
                <div
                  className={refined ? "mpt-done mpt-done-refined" : "mpt-done"}
                  data-brief-ready={brief ? "true" : "false"}
                >
                  <div className="mpt-done-copy">
                    <span className="mpt-done-kicker mpt-enter">
                      <PixelIcon name="check" /> Brief ready
                    </span>
                    <p className="mpt-done-title mpt-enter">{built.name}</p>
                    {refined && UI_FEATURES.beforeAfterSlider ? (
                      <div className="mpt-enter">
                        <BeforeAfterSlider beforeText={built.prompt} afterText={refined.refined_prompt} />
                      </div>
                    ) : refined ? (
                      <pre className="mpt-refined-pre mpt-enter">{refined.refined_prompt}</pre>
                    ) : (
                      <p className="mpt-done-prompt mpt-enter">{built.prompt}</p>
                    )}
                    <div className="mpt-done-actions mpt-enter">
                      {brief?.client_url && (
                        <button
                          type="button"
                          className="mpt-ghost"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(brief.client_url || "")
                              setCopiedClientLink(true)
                              window.setTimeout(() => setCopiedClientLink(false), 2000)
                            } catch {
                              setSubmitError("Could not copy the client link. Open the link below and copy it from the address bar.")
                            }
                          }}
                        >
                          {copiedClientLink ? "Link copied" : "Copy client link"}
                        </button>
                      )}
                      {refined && (
                        <>
                          <button type="button" className="mpt-ghost" onClick={copyRefined} aria-live="polite">
                            {copied ? "Copied" : "Copy"}
                          </button>
                          <button type="button" className="mpt-ghost" onClick={downloadRefined}>
                            Download .md
                          </button>
                        </>
                      )}
                      <button type="button" className="mpt-ghost" onClick={() => reset(true)}>
                        Refine request
                      </button>
                      <button type="button" className="mpt-solid" onClick={() => reset(false)}>
                        New brief
                      </button>
                    </div>
                  </div>
                  {brief ? (
                    <>
                      <ol className="mpt-finished-steps" aria-label="Five completed brief steps">
                        {BUILD_STEPS.map((title, index) => (
                          <li className="mpt-finished-step mpt-enter" key={title}>
                            <span className="mpt-step-mark" aria-hidden="true"><PixelIcon name="check" /></span>
                            <div className="mpt-finished-copy">
                              <strong className="mpt-finished-title">{title}</strong>
                              <p className="mpt-finished-output">{completedStepOutputs[index]}</p>
                            </div>
                          </li>
                        ))}
                      </ol>
                      <div className="mpt-result mpt-enter" aria-label="Extracted brief">
                        {brief.items.map((item) => (
                          <article className="mpt-result-item" key={item.key}>
                            {item.status === "assumption" ? (
                              <span className="mpt-result-status" data-status="assumption">
                                <span aria-hidden="true">△</span> Assumption
                              </span>
                            ) : item.status === "confirmed" && item.evidence_quote?.trim() ? (
                              <span className="mpt-result-status" data-status="confirmed">
                                <span aria-hidden="true">✓</span> Confirmed
                              </span>
                            ) : (
                              <span className="mpt-result-status" data-status="unverified">
                                <span aria-hidden="true">✕</span> {item.status === "missing" ? "Missing" : "Unverified"}
                              </span>
                            )}
                            <div className="mpt-result-label">
                              <strong>{item.label}</strong>
                            </div>
                            <p>{item.value || item.question}</p>
                            {item.evidence_quote && <blockquote>“{item.evidence_quote}”</blockquote>}
                          </article>
                        ))}
                      </div>
                      {(brief.acceptance_criteria?.length || 0) > 0 && (
                        <section className="mpt-acceptance mpt-enter" aria-labelledby="mpt-acceptance-title">
                          <h2 id="mpt-acceptance-title">Acceptance checklist · confirmed requirements</h2>
                          <p>Use these client-confirmed details to check the finished work.</p>
                          {brief.acceptance_criteria?.map((criterion) => (
                            <label className="mpt-acceptance-item" key={criterion.key}>
                              <input
                                type="checkbox"
                                checked={checkedCriteria[criterion.key] || false}
                                onChange={(event) => setCheckedCriteria((current) => ({
                                  ...current,
                                  [criterion.key]: event.target.checked,
                                }))}
                              />
                              <span>
                                <strong>{criterion.label}: {criterion.requirement}</strong>
                                <small>Client evidence: “{criterion.evidence_quote}”</small>
                              </span>
                            </label>
                          ))}
                        </section>
                      )}
                      {brief.client_url && (
                        <p className="mpt-result-link mpt-enter">
                          Client questionnaire: <a href={brief.client_url} target="_blank" rel="noreferrer">{brief.client_url}</a>
                        </p>
                      )}
                      {brief.next_question && (
                        <section className="mpt-follow-up mpt-enter" aria-labelledby="mpt-follow-up-title">
                          <h2 id="mpt-follow-up-title">Share-ready client follow-up</h2>
                          <p>Starts with the highest-priority unanswered question. Review the message before sharing it.</p>
                          <label>
                            Tone
                            <select value={followUpTone} onChange={(event) =>
                              setFollowUpTone(event.target.value as "warm" | "professional" | "brief")}>
                              <option value="warm">Warm</option>
                              <option value="professional">Professional</option>
                              <option value="brief">Brief</option>
                            </select>
                          </label>
                          <label>
                            Message
                            <textarea rows={5} value={followUpMessage}
                              onChange={(event) => setFollowUpMessage(event.target.value)} />
                          </label>
                          <div className="mpt-follow-up-actions">
                            <button type="button" className="mpt-ghost" onClick={copyFollowUp}>
                              {followUpCopied ? "Copied" : "Copy message"}
                            </button>
                            <a className="mpt-ghost" href={`https://wa.me/?text=${encodeURIComponent(followUpMessage)}`}
                              target="_blank" rel="noreferrer">Open in WhatsApp</a>
                          </div>
                        </section>
                      )}
                    </>
                  ) : !refined ? (
                    <div className="mpt-device mpt-enter" data-kind={/mobile|phone/i.test(built.platform) ? "phone" : "screen"} aria-hidden="true">
                      <div className="mpt-device-top">
                        <i />
                        <span>{built.name}</span>
                      </div>
                      <div className="mpt-device-hero" />
                      <div className="mpt-device-row">
                        <i />
                        <span />
                      </div>
                      <div className="mpt-device-row">
                        <i />
                        <span />
                      </div>
                      <div className="mpt-device-row">
                        <i />
                        <span />
                      </div>
                      <div className="mpt-device-tabs">
                        <i />
                        <i />
                        <i />
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
            </form>
            {submitError && <p className="mpt-error" role="alert">{submitError}</p>}
            {UI_FEATURES.vaguenessMeter && phase === "idle" && prompt.trim().length > 0 && (
              <div
                className="mpt-meter"
                role="meter"
                aria-label="Prompt clarity"
                aria-valuemin={0}
                aria-valuemax={briefDetails.total}
                aria-valuenow={briefDetails.score}
                aria-valuetext={`${briefDetails.label} (${briefDetails.score} of ${briefDetails.total} details)`}
                data-level={briefDetails.label === "Clear" ? "clear" : briefDetails.label === "Getting there" ? "mid" : "vague"}
              >
                <span className="mpt-meter-bar" aria-hidden="true">
                  {Array.from({ length: briefDetails.total }).map((_, i) => (
                    <i key={i} data-filled={i < briefDetails.score ? "true" : "false"} />
                  ))}
                </span>
                <span className="mpt-meter-label">{briefDetails.label}</span>
              </div>
            )}
            {UI_FEATURES.missingInfoChips && phase === "idle" && prompt.trim().length > 0 && briefDetails.missing.length > 0 && (
              <div className="mpt-missing-chips" role="group" aria-label="Add missing brief details">
                {briefDetails.missing.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="mpt-missing-chip"
                    onClick={() => appendMissingDetail(item.insertText)}
                  >
                    + {item.label}
                  </button>
                ))}
              </div>
            )}
            <p className="mpt-hint">
              <kbd>Enter</kbd> to analyze <span aria-hidden="true">/</span> <kbd>Shift</kbd> + <kbd>Enter</kbd> for new brief
            </p>
            {emptyError && phase === "idle" && (
              <p className="mpt-empty-msg" role="alert">
                Describe your project first so OneAsk can analyze it.
              </p>
            )}
            {refineFailed && phase === "idle" && (
              <p className="mpt-empty-msg" role="alert">
                Couldn&apos;t refine. Press Enter to try again.
              </p>
            )}
          </div>

          <button type="button" className="mpt-cue" onClick={() => go("pricing")} aria-label="Scroll to examples">
            <PixelIcon name="down" />
          </button>
        </section>

        <section ref={pricingRef} className="mpt-section mpt-pricing" aria-labelledby={ids.price}>
          <div className="mpt-inner">
            <div className="mpt-sec-head">
              <span className="mpt-kicker">
                <i /> Examples
              </span>
              <h2 id={ids.price} className="mpt-h2" aria-label={pricingTitle}>
                <span className="mpt-sr">{pricingTitle}</span>
                <PixelText text={pricingTitle} className="mpt-sec-title" />
              </h2>
              <p className="mpt-lede">{pricingLede}</p>
              {hasPricing && (
                <div className="mpt-cycle" role="group" aria-label="Billing cycle" data-yearly={yearly ? "true" : "false"}>
                  <span className="mpt-cycle-pill" aria-hidden="true" />
                  <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>
                    Monthly
                  </button>
                  <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>
                    Yearly <em>-{Math.round(yearlyDiscount * 100)}%</em>
                  </button>
                </div>
              )}
            </div>
            <ul className="mpt-plans">
              {plans.map((p, i) => (
                <li
                  key={p.name}
                  className="mpt-plan mpt-glass"
                  data-featured={p.featured ? "true" : undefined}
                  onPointerMove={tilt}
                  onPointerDown={pressCard}
                  onPointerUp={releaseCard}
                  onPointerCancel={releaseCard}
                  onPointerLeave={(e) => { untilt(e); releaseCard(e) }}
                >
                  <div className="mpt-plan-head">
                    <h3>{p.name}</h3>
                    {p.badge && <span className="mpt-badge">{p.badge}</span>}
                  </div>
                  <p className="mpt-plan-blurb">{typeof p.price === "number" ? p.blurb : <>&ldquo;{p.blurb}&rdquo;</>}</p>
                  {typeof p.price === "number" && (
                    <p className="mpt-price">
                      <span
                        ref={(el) => {
                          priceRefs.current[i] = el
                        }}
                        className="mpt-price-num"
                      >
                        {money(p.price, currency)}
                      </span>
                      <span className="mpt-price-per">
                        / month
                        <small>{p.price === 0 ? "free forever" : yearly ? "billed yearly" : "billed monthly"}</small>
                      </span>
                    </p>
                  )}
                  <button type="button" className={p.featured ? "mpt-solid mpt-plan-cta" : "mpt-ghost mpt-plan-cta"} onClick={() => selectExample(p)}>
                    {p.cta}
                  </button>
                  {p.features && p.features.length > 0 && (
                    <ul className="mpt-plan-list">
                      {p.features.map((f) => (
                        <li key={f}>
                          <PixelIcon name="check" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section ref={featuresRef} className="mpt-section mpt-features" aria-labelledby={ids.feat}>
          <div className="mpt-inner">
            <div className="mpt-sec-head">
              <span className="mpt-kicker">
                <i /> Features
              </span>
              <h2 id={ids.feat} className="mpt-h2" aria-label={featuresTitle}>
                <span className="mpt-sr">{featuresTitle}</span>
                <PixelText text={featuresTitle} className="mpt-sec-title" />
              </h2>
              <p className="mpt-lede">{featuresLede}</p>
            </div>
            <ul className="mpt-features-grid">
              {features.map((f, i) => (
                <li key={f.title} className="mpt-feature mpt-glass" onPointerMove={tilt} onPointerDown={pressCard} onPointerUp={releaseCard} onPointerCancel={releaseCard} onPointerLeave={(e) => { untilt(e); releaseCard(e) }}>
                  <span className="mpt-feature-num" aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="mpt-feature-icon">
                    <PixelIcon name={f.icon} />
                  </span>
                  <h3>{f.title}</h3>
                  <p>{f.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="mpt-foot">
        <div className="mpt-inner">
          <div className="mpt-foot-mark" aria-hidden="true">
            <PixelText text={brand} />
          </div>
          <div className="mpt-foot-row">
            <span className="mpt-foot-brand">
              <FMark className="mpt-mark-sm" />
              {footerNote}
            </span>
            <span className="mpt-foot-links">
              <button type="button" onClick={() => go("pricing")}>
                Examples
              </button>
              <button type="button" onClick={() => go("features")}>
                Features
              </button>
              <button type="button" onClick={() => go("home", true)}>
                Back to top
              </button>
            </span>
          </div>
        </div>
      </footer>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

const MPT_CSS = `
.mpt-root{--mpt-bg:#050506;--mpt-fg:#f5f5f6;--mpt-mute:#b8b8c2;--mpt-dim:#94949e;--mpt-line:rgba(214,228,255,.13);--mpt-glass:rgba(32,32,36,.62);--mpt-ease:cubic-bezier(.16,1,.3,1);--mpt-dur-fast:220ms;--mpt-dur-mid:340ms;--mpt-dur-morph:600ms;--mpt-pxs:clamp(3.4px,min(.62vw + 1.6px,1.05svh + .9px),8.2px);position:relative;isolation:isolate;min-height:var(--mpt-h);background:var(--mpt-bg);color:var(--mpt-fg);overflow-x:clip;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-align:left;line-height:1.5}
.mpt-root :where(svg,canvas,img){display:block;max-width:none}
.mpt-root :where(button){font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;-webkit-tap-highlight-color:transparent}
.mpt-root :where(h1,h2,h3,p,ul,ol,li,figure){margin:0;padding:0}
.mpt-root :where(ul,ol){list-style:none}
.mpt-root :where(button,textarea,a,input,[role="slider"]):focus-visible{outline:2px solid var(--mpt-a2);outline-offset:3px;border-radius:8px}
.mpt-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.mpt-cursor{position:fixed;left:0;top:0;z-index:100;width:20px;height:26px;opacity:0;pointer-events:none;will-change:transform,opacity;transition:opacity .16s ease}
.mpt-cursor[data-visible="true"]{opacity:1}
.mpt-root[data-cursor-active="true"],.mpt-root[data-cursor-active="true"] *{cursor:none!important}
.mpt-cursor-arrow{display:block;width:20px;height:26px;overflow:visible;transform-origin:2px 2px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.8)) drop-shadow(0 0 5px var(--mpt-glow));transition:transform .18s cubic-bezier(.16,1,.3,1),filter .18s ease}
.mpt-cursor-outline{fill:#f4f5f8;stroke:#11131a;stroke-width:2.4;stroke-linejoin:round}
.mpt-cursor-detail{fill:none;stroke:var(--mpt-a2);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.mpt-cursor-pixel{fill:var(--mpt-a2);filter:drop-shadow(0 0 3px var(--mpt-glow))}
.mpt-cursor[data-interactive="true"] .mpt-cursor-arrow{transform:scale(1.06) rotate(-4deg);filter:drop-shadow(0 1px 2px rgba(0,0,0,.8)) drop-shadow(0 0 7px var(--mpt-glow))}
.mpt-cursor[data-pressed="true"] .mpt-cursor-arrow{transform:scale(.96)}
.mpt-root[data-motion="reduced"] .mpt-cursor-arrow{transition:none}

.mpt-sky{position:sticky;top:0;height:var(--mpt-h);margin-bottom:calc(var(--mpt-h) * -1);z-index:0;overflow:hidden;background:radial-gradient(60% 50% at 50% 55%,#2a2b33,transparent 70%),radial-gradient(80% 60% at 80% 120%,#2b1b2b,transparent 70%),#050506}
.mpt-canvas{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity 1.2s ease}
.mpt-root[data-sky="webgl"] .mpt-canvas{opacity:.68}
.mpt-grain{position:absolute;inset:0;width:100%;height:100%;background:radial-gradient(62% 50% at 50% 42%,rgba(5,5,6,.28),transparent 72%),linear-gradient(180deg,rgba(5,5,6,.62),transparent 20%,transparent 68%,rgba(5,5,6,.68));pointer-events:none}

.mpt-header{position:sticky;top:0;z-index:30;height:0}
.mpt-bar{position:relative;display:flex;align-items:center;justify-content:space-between;gap:16px;height:72px;padding:0 clamp(18px,4.6vw,64px);transition:background-color .4s ease,box-shadow .4s ease,backdrop-filter .4s ease}
.mpt-header.is-scrolled .mpt-bar{background:rgba(8,8,10,.94);backdrop-filter:blur(18px) saturate(140%);-webkit-backdrop-filter:blur(18px) saturate(140%);box-shadow:0 1px 0 var(--mpt-line)}
.mpt-brand{display:inline-flex;align-items:center;gap:11px;font-size:18px;font-weight:600;letter-spacing:-.015em}
.mpt-mark{width:32px;height:32px;transition:transform .5s cubic-bezier(.16,1,.3,1)}
.mpt-brand:active .mpt-mark{transform:rotate(-8deg) scale(.98)}
.mpt-links{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;gap:6px;padding:4px;border-radius:14px}
.mpt-pill{position:absolute;left:0;top:4px;height:calc(100% - 8px);border-radius:10px;background:rgba(255,255,255,.1);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1);transition:transform .55s cubic-bezier(.16,1,.3,1),width .55s cubic-bezier(.16,1,.3,1),opacity .3s ease;pointer-events:none}
.mpt-link{position:relative;padding:8px 16px;font-size:16px;color:rgba(245,245,246,.86);border-radius:10px;transition:color .2s,transform var(--mpt-dur-fast) var(--mpt-ease)}
.mpt-link[aria-current="true"],.mpt-link:active{color:#fff}
.mpt-link:active{transform:scale(.96)}
.mpt-cta{display:grid;place-items:center;height:42px;padding:0 20px;border-radius:12px;font-size:15px;font-weight:550;letter-spacing:-.01em;background:linear-gradient(180deg,#3d3d41,#1c1c20);box-shadow:inset 0 1px 0 rgba(255,255,255,.12),inset 0 0 0 1px rgba(255,255,255,.06),0 6px 18px rgba(0,0,0,.35);transition:filter .2s,transform .2s}
.mpt-cta:active{filter:brightness(1.18);transform:translateY(1px) scale(.98)}
.mpt-burger{display:none;width:40px;height:40px;border-radius:12px;background:rgba(255,255,255,.08);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);place-items:center;align-content:center;gap:5px;transition:background var(--mpt-dur-fast) var(--mpt-ease),transform var(--mpt-dur-fast) var(--mpt-ease)}
.mpt-burger:active{background:rgba(255,255,255,.16);transform:scale(.95)}
.mpt-burger span{display:block;width:16px;height:1.6px;border-radius:2px;background:#fff;transition:transform .35s cubic-bezier(.16,1,.3,1)}
.mpt-burger[aria-expanded="true"] span:first-child{transform:translateY(3.3px) rotate(45deg)}
.mpt-burger[aria-expanded="true"] span:last-child{transform:translateY(-3.3px) rotate(-45deg)}
.mpt-sheet{display:none}

.mpt-hero{position:relative;z-index:1;container-type:inline-size;min-height:max(var(--mpt-h),600px);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(30px,6.2svh,56px);padding:96px clamp(16px,4vw,40px) 88px}
.mpt-h1{display:flex;flex-direction:column;align-items:center;gap:calc(var(--mpt-pxs) * 2.1);color:#fff;filter:drop-shadow(0 4px 22px rgba(0,0,0,.55));cursor:default}
.mpt-ptext{height:auto;overflow:visible;fill:currentColor}
.mpt-h1 .mpt-ptext{width:min(calc(var(--mpt-pxs) * var(--w)),calc(min(100cqi - 32px,1100px) * var(--w) / var(--wmax)))}
.mpt-px{transform-box:fill-box;transform-origin:center;transition:fill .7s ease}
.mpt-px.is-lit{fill:var(--mpt-a2);transition:fill .25s ease}
.mpt-local-drafts{width:min(720px,100%);padding:12px 14px;border:1px solid rgba(255,255,255,.13);border-radius:14px;background:rgba(16,18,24,.72);color:#e6e8ef;font-size:12px}
.mpt-local-drafts-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.mpt-local-drafts-head>span,.mpt-local-draft-open small{color:#aeb3c0;font-size:10px}
.mpt-local-drafts-toggle,.mpt-local-draft-delete{color:#d9eaff;font:inherit}
.mpt-local-drafts-toggle{font-weight:650}
.mpt-local-drafts-list{display:grid;gap:6px;margin:10px 0 0;padding:0;list-style:none}
.mpt-local-drafts-list li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid rgba(255,255,255,.08)}
.mpt-local-draft-open{display:grid;gap:3px;min-width:0;text-align:left}
.mpt-local-draft-open strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mpt-local-draft-delete{color:#ffaaaa}
.mpt-local-drafts-error{margin:8px 0 0;color:#ffaaaa}
.mpt-question-library{width:min(720px,100%);padding:12px 14px;border:1px solid rgba(255,255,255,.13);border-radius:14px;background:rgba(16,18,24,.72);color:#e6e8ef;font-size:12px}
.mpt-question-library summary{cursor:pointer;font-weight:650;color:#d9eaff}
.mpt-question-library>p{margin:8px 0;color:#aeb3c0;font-size:11px}
.mpt-question-library label,.mpt-follow-up label{display:grid;gap:5px;margin:10px 0;color:#c9ccd5;font-size:13px}
.mpt-question-library select,.mpt-question-library textarea,.mpt-follow-up select,.mpt-follow-up textarea{width:100%;padding:9px 10px;border:1px solid rgba(255,255,255,.16);border-radius:9px;background:#111216;color:#f3f3f6;font:inherit}
.mpt-question-save{padding:7px 10px!important;border:1px solid rgba(255,255,255,.2)!important;border-radius:8px!important;background:rgba(255,255,255,.08)!important;color:#e6e8ef!important}
.mpt-question-list{display:grid;gap:6px;margin:10px 0 0;padding:0;list-style:none}
.mpt-question-list li{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid rgba(255,255,255,.08);overflow-wrap:anywhere}
.mpt-question-actions{display:flex;gap:8px;flex-shrink:0}
.mpt-question-actions button{color:#d9eaff!important;font-size:10px!important}
.mpt-question-actions button:last-child{color:#ffaaaa!important}

.mpt-composer-wrap{width:min(720px,100%);display:flex;flex-direction:column;align-items:center;gap:14px}
.mpt-composer{--mx:50%;--my:0%;position:relative;width:100%;border-radius:26px;padding:22px 18px 16px 24px;background:var(--mpt-glass);backdrop-filter:blur(26px) saturate(150%);-webkit-backdrop-filter:blur(26px) saturate(150%);box-shadow:inset 0 0 0 1px var(--mpt-line),inset 0 1px 0 rgba(255,255,255,.08),0 24px 70px rgba(0,0,0,.5);transition:box-shadow .35s ease}
.mpt-composer:focus-within{box-shadow:inset 0 0 0 1px rgba(214,228,255,.24),inset 0 1px 0 rgba(255,255,255,.1),0 0 0 6px rgba(255,255,255,.035),0 24px 70px rgba(0,0,0,.55)}
.mpt-composer[data-nudge="true"]{animation:mpt-nudge .45s cubic-bezier(.36,.07,.19,.97)}
@keyframes mpt-nudge{20%{transform:translateX(-7px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(2px)}}
.mpt-sheen{position:absolute;inset:0;width:100%;height:100%;border-radius:inherit;pointer-events:none;background:radial-gradient(420px circle at var(--mx) var(--my),rgba(255,255,255,.075),transparent 55%);opacity:.9}
.mpt-field{position:relative}
.mpt-input{display:block;width:100%;min-height:52px;max-height:480px;resize:none;border:0;outline:0;background:transparent;color:var(--mpt-fg);font:inherit;font-size:16px;line-height:1.55;letter-spacing:.005em;padding:0;overflow-y:hidden;field-sizing:content}
.mpt-root .mpt-input:focus-visible{outline:none}
.mpt-ph{position:absolute;left:0;top:0;right:0;font-size:16px;line-height:1.55;color:#b8b8c0;pointer-events:none;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.mpt-caret{display:inline-block;width:2px;height:1.05em;margin-left:2px;vertical-align:-2px;background:var(--mpt-a2);animation:mpt-blink 1s steps(1) infinite}
@keyframes mpt-blink{50%{opacity:0}}
.mpt-files{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.mpt-file{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 6px 0 9px;border-radius:9px;font-size:12px;color:#c9c9ce;background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);max-width:220px}
.mpt-file span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mpt-file .mpt-picon{width:11px;height:11px;fill:var(--mpt-a2)}
.mpt-file button{width:18px;height:18px;border-radius:6px;font-size:11px;color:#9a9aa2;display:grid;place-items:center}
.mpt-file button:active{background:rgba(255,255,255,.1);color:#fff}
.mpt-tools{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:22px}
.mpt-chips{display:flex;flex-wrap:wrap;gap:6px}
.mpt-chip{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 11px 0 9px;border-radius:10px;font-size:12.5px;font-weight:500;color:#9d9da4;background:linear-gradient(180deg,rgba(255,255,255,.085),rgba(255,255,255,.04));box-shadow:inset 0 0 0 1px rgba(255,255,255,.06);transition:color .2s,background .2s,box-shadow .2s,transform .2s}
.mpt-chip .mpt-picon{width:12px;height:12px;fill:currentColor}
.mpt-chip[aria-checked="true"]{color:#fff;background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,.08));box-shadow:inset 0 0 0 1px rgba(255,255,255,.2)}
.mpt-chip[aria-checked="true"] .mpt-picon{fill:var(--mpt-a2)}
.mpt-chip:active{color:#fff;background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,.08));transform:scale(.96)}
.mpt-right{display:flex;align-items:center;gap:6px;flex:none}
.mpt-model-wrap{position:relative}
.mpt-model{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 10px;border-radius:10px;font-size:12.5px;color:#a3a3aa;transition:background .2s,color .2s,transform var(--mpt-dur-fast) var(--mpt-ease)}
.mpt-model[aria-expanded="true"],.mpt-model:active{background:rgba(255,255,255,.09);color:#fff}
.mpt-model:active{transform:scale(.97)}
.mpt-model .mpt-picon{width:11px;height:11px;fill:var(--mpt-a2)}
.mpt-chev{width:9px;height:6px;transition:transform .3s}
.mpt-model[aria-expanded="true"] .mpt-chev{transform:rotate(180deg)}
.mpt-menu{position:absolute;right:0;bottom:calc(100% + 10px);z-index:5;min-width:200px;padding:6px;border-radius:14px;background:rgba(22,22,26,.94);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 18px 50px rgba(0,0,0,.55);transform-origin:90% 100%;animation:mpt-pop .28s cubic-bezier(.16,1,.3,1)}
@keyframes mpt-pop{from{opacity:0;transform:translateY(6px) scale(.96)}}
.mpt-menu-item{display:flex;width:100%;align-items:baseline;justify-content:space-between;gap:16px;padding:9px 10px;border-radius:9px;font-size:13.5px;text-align:left}
.mpt-menu-item small{font-size:11.5px;color:#7d7d85}
.mpt-menu-item:focus-visible,.mpt-menu-item:active{background:rgba(255,255,255,.08)}
.mpt-menu-item[aria-checked="true"] span{color:var(--mpt-a2)}
.mpt-attach{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;color:#a6a6ad;transition:background .2s,color .2s,transform var(--mpt-dur-fast) var(--mpt-ease)}
.mpt-attach svg{width:19px;height:19px}
.mpt-attach:active{color:#fff;background:rgba(255,255,255,.09);transform:scale(.94)}
.mpt-send{position:relative;width:38px;height:38px;margin-left:4px;border-radius:50%;display:grid;place-items:center;background:linear-gradient(160deg,var(--mpt-a1),var(--mpt-a2) 48%,var(--mpt-a3));box-shadow:inset 0 1px 0 rgba(255,255,255,.55),0 4px 16px var(--mpt-glow);transition:transform .3s cubic-bezier(.16,1,.3,1),filter .2s,opacity .3s}
.mpt-send .mpt-picon{width:14px;height:14px;fill:var(--mpt-ink)}
.mpt-send[data-ready="false"]{filter:saturate(.35) brightness(.8)}
.mpt-send[data-ready="true"]{animation:mpt-ready 2.4s ease-in-out infinite}
@keyframes mpt-ready{50%{box-shadow:inset 0 1px 0 rgba(255,255,255,.55),0 4px 26px var(--mpt-glow),0 0 0 6px rgba(255,255,255,.04)}}
.mpt-send:active{filter:brightness(1.08);transform:scale(.93)}
.mpt-hint{display:inline-flex;align-items:center;gap:5px;padding:5px 12px;border-radius:999px;background:rgba(8,8,12,.58);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.09);font-size:12px;color:#d6d6de;letter-spacing:.01em;text-shadow:0 1px 6px rgba(0,0,0,.7)}
.mpt-hint kbd{font:inherit;font-size:11px;padding:1px 6px;border-radius:5px;background:rgba(28,28,34,.85);box-shadow:inset 0 0 0 1px rgba(255,255,255,.18);color:#f2f2f7}
.mpt-error{max-width:100%;font-size:13px;color:#ffb4a8;text-align:center}
.mpt-missing-chips{display:flex;flex-wrap:wrap;justify-content:center;gap:7px;width:100%;animation:mpt-ui-in var(--mpt-dur-mid) var(--mpt-ease) both}
.mpt-missing-chip{display:inline-flex;align-items:center;height:28px;padding:0 11px;border-radius:999px;font-size:12px;font-weight:500;color:#d8d8e0;background:rgba(32,32,36,.52);backdrop-filter:blur(14px) saturate(140%);-webkit-backdrop-filter:blur(14px) saturate(140%);box-shadow:inset 0 0 0 1px rgba(214,228,255,.16),0 4px 14px rgba(0,0,0,.28);transition:color var(--mpt-dur-fast) var(--mpt-ease),background var(--mpt-dur-fast) var(--mpt-ease),box-shadow var(--mpt-dur-fast) var(--mpt-ease),transform var(--mpt-dur-fast) var(--mpt-ease)}
.mpt-missing-chip:active{color:#fff;background:rgba(255,255,255,.16);box-shadow:inset 0 0 0 1px rgba(169,220,255,.45),0 6px 18px rgba(0,0,0,.32);transform:scale(.96)}
.mpt-meter{display:inline-flex;align-items:center;gap:10px;padding:5px 11px;border-radius:999px;background:rgba(20,20,24,.46);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:inset 0 0 0 1px rgba(214,228,255,.12);font-size:11.5px;font-weight:550;letter-spacing:.02em;color:var(--mpt-mute);text-shadow:0 1px 6px rgba(0,0,0,.6);animation:mpt-ui-in var(--mpt-dur-mid) var(--mpt-ease) both}
.mpt-meter-bar{display:inline-flex;align-items:center;gap:4px}
.mpt-meter-bar i{display:block;width:20px;height:5px;border-radius:1.5px;background:rgba(255,255,255,.14);transition:background-color var(--mpt-dur-mid) var(--mpt-ease),box-shadow var(--mpt-dur-mid) var(--mpt-ease),transform var(--mpt-dur-mid) var(--mpt-ease)}
.mpt-meter-bar i[data-filled="true"]{background:var(--mpt-a2);box-shadow:0 0 8px var(--mpt-glow)}
.mpt-meter[data-level="vague"] .mpt-meter-bar i[data-filled="true"]{background:#f4b860;box-shadow:0 0 8px rgba(244,184,96,.38)}
.mpt-meter[data-level="vague"] .mpt-meter-label{color:#f4d3a1}
.mpt-meter[data-level="mid"] .mpt-meter-label{color:var(--mpt-a2)}
.mpt-meter[data-level="clear"] .mpt-meter-bar i[data-filled="true"]{background:var(--mpt-a1);box-shadow:0 0 10px var(--mpt-glow)}
.mpt-meter[data-level="clear"] .mpt-meter-label{color:#fff}
.mpt-morph{position:absolute;inset:18px 20px 18px 22px;max-height:68px;display:grid;grid-template-columns:repeat(16,minmax(0,1fr));grid-template-rows:repeat(3,1fr);gap:5px;pointer-events:none;z-index:4;overflow:hidden;contain:layout paint;backface-visibility:hidden}
.mpt-morph[data-compact="true"]{grid-template-columns:repeat(8,minmax(0,1fr));gap:6px}
.mpt-tap-ripple{position:absolute;width:88px;height:88px;margin:-44px 0 0 -44px;border-radius:50%;pointer-events:none;z-index:2;background:radial-gradient(circle,rgba(169,220,255,.22),rgba(169,220,255,.06) 55%,transparent 72%);box-shadow:inset 0 0 0 1px rgba(169,220,255,.28);animation:mpt-tap-ring .55s var(--mpt-ease) forwards}
@keyframes mpt-tap-ring{0%{opacity:.9;transform:scale(.2)}100%{opacity:0;transform:scale(1.15)}}
.mpt-morph i{display:block;border-radius:3px;background:rgba(169,220,255,.5);opacity:0;will-change:transform,opacity;backface-visibility:hidden;animation:mpt-morph-burst var(--mpt-dur-morph) var(--mpt-ease) var(--dl,0ms) both}
.mpt-morph i[data-tone="0"]{background:rgba(232,246,255,.68)}
.mpt-morph i[data-tone="1"]{background:rgba(169,220,255,.56)}
.mpt-morph i[data-tone="2"]{background:rgba(153,178,220,.44)}
.mpt-morph i[data-tone="3"]{background:rgba(245,224,199,.40)}
@keyframes mpt-ui-in{from{opacity:0;transform:translate3d(0,6px,0)}to{opacity:1;transform:translate3d(0,0,0)}}
@keyframes mpt-morph-burst{0%{opacity:.9;transform:translate3d(0,0,0) scale(1)}45%{opacity:.72;transform:translate3d(calc(var(--dx,0px) * .5),calc(var(--dy,0px) * .5),0) scale(.86)}100%{opacity:0;transform:translate3d(var(--dx,0px),var(--dy,0px),0) scale(.25)}}

.mpt-build{display:flex;flex-direction:column;gap:14px;padding:2px 6px 0 0}
.mpt-build-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.mpt-build-title{font-size:16px;font-weight:600;letter-spacing:-.01em}
.mpt-build-pct{font-size:13px;color:var(--mpt-a2);font-variant-numeric:tabular-nums}
.mpt-progress{height:4px;border-radius:4px;background:rgba(255,255,255,.08);overflow:hidden}
.mpt-progress span{display:block;width:100%;height:4px;border-radius:4px;background:linear-gradient(90deg,var(--mpt-a3),var(--mpt-a1));transform-origin:0 50%;transition:transform .6s cubic-bezier(.16,1,.3,1)}
.mpt-steps{display:grid;gap:8px}
.mpt-step{display:flex;align-items:center;gap:10px;font-size:14px;color:#6f6f77;transition:color .4s}
.mpt-step[data-state="active"]{color:#fff}
.mpt-step[data-state="done"]{color:#b4b4bb}
.mpt-step-mark{width:16px;height:16px;display:grid;place-items:center;flex:none}
.mpt-step-mark .mpt-picon{width:13px;height:13px;fill:var(--mpt-a2)}
.mpt-step-mark i{width:6px;height:6px;border-radius:1.5px;background:currentColor;opacity:.5}
.mpt-step[data-state="active"] .mpt-step-mark i{opacity:1;background:var(--mpt-a2);box-shadow:8px 0 0 -1px var(--mpt-a2),-8px 0 0 -1px var(--mpt-a2);animation:mpt-spin 1s steps(4) infinite}
@keyframes mpt-spin{to{transform:rotate(360deg)}}
.mpt-build-foot{display:flex;justify-content:flex-end}
.mpt-ghost,.mpt-solid{display:inline-grid;place-items:center;height:38px;padding:0 16px;border-radius:11px;font-size:14px;font-weight:550;letter-spacing:-.005em;transition:background .2s,filter .2s,transform .2s}
.mpt-ghost{background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1)}
.mpt-solid{color:var(--mpt-ink);background:linear-gradient(160deg,var(--mpt-a1),var(--mpt-a2) 55%,var(--mpt-a3));box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 6px 20px var(--mpt-glow)}
.mpt-ghost:active{background:rgba(255,255,255,.15);transform:translateY(1px) scale(.98)}
.mpt-solid:active{filter:brightness(1.08);transform:translateY(1px) scale(.98)}

.mpt-done{display:grid;grid-template-columns:1fr auto;gap:22px;align-items:center}
.mpt-done-refined{grid-template-columns:minmax(0,1fr)}
.mpt-refined-pre{margin:4px 0 0;padding:14px 16px;border-radius:14px;background:rgba(12,12,16,.55);box-shadow:inset 0 0 0 1px rgba(214,228,255,.12);font:inherit;font-size:13.5px;line-height:1.55;color:#e6e6ee;white-space:pre-wrap;word-break:break-word;max-height:280px;overflow:auto}
.mpt-compare{position:relative;width:100%;min-height:220px;max-height:320px;border-radius:16px;overflow:hidden;background:rgba(12,12,16,.58);box-shadow:inset 0 0 0 1px rgba(214,228,255,.16);margin-top:4px;contain:layout paint}
.mpt-compare-layer{position:absolute;inset:0;padding:34px 16px 14px;overflow:auto;scrollbar-width:thin}
.mpt-compare-after{background:linear-gradient(180deg,rgba(95,178,242,.08),rgba(12,12,16,.52))}
.mpt-compare-before{background:rgba(20,20,26,.94);clip-path:inset(0 calc(100% - var(--split,45%)) 0 0);transition:clip-path var(--mpt-dur-fast) var(--mpt-ease);will-change:clip-path}
.mpt-compare[data-dragging="true"] .mpt-compare-before{transition:none}
.mpt-compare-tag{position:absolute;top:10px;font-size:10.5px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;padding:2px 8px;border-radius:999px;pointer-events:none}
.mpt-compare-tag-before{left:12px;color:#d6d6de;background:rgba(255,255,255,.1);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14)}
.mpt-compare-tag-after{right:12px;color:var(--mpt-ink);background:linear-gradient(160deg,var(--mpt-a1),var(--mpt-a2))}
.mpt-compare-text{margin:0;font:inherit;font-size:13px;line-height:1.55;color:#e6e6ee;white-space:pre-wrap;word-break:break-word}
.mpt-compare-handle{position:absolute;top:0;bottom:0;left:var(--split,45%);width:28px;transform:translateX(-50%);display:grid;place-items:center;cursor:ew-resize;touch-action:none;z-index:3;transition:left var(--mpt-dur-fast) var(--mpt-ease)}
.mpt-compare[data-dragging="true"] .mpt-compare-handle{transition:none}
.mpt-compare-handle::before{content:"";position:absolute;top:0;bottom:0;left:50%;width:1.5px;transform:translateX(-50%);background:linear-gradient(180deg,rgba(232,246,255,.2),rgba(169,220,255,.85),rgba(232,246,255,.2));box-shadow:0 0 12px var(--mpt-glow)}
.mpt-compare-grip{position:relative;width:24px;height:36px;border-radius:999px;display:flex;align-items:center;justify-content:center;gap:3px;background:rgba(28,28,36,.82);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:inset 0 0 0 1px rgba(214,228,255,.32),0 6px 18px rgba(0,0,0,.45)}
.mpt-compare-grip i{display:block;width:1.5px;height:12px;border-radius:2px;background:var(--mpt-a1)}
.mpt-empty-msg{font-size:12.5px;color:#f7c597;padding:4px 12px;border-radius:999px;background:rgba(36,22,12,.68);box-shadow:inset 0 0 0 1px rgba(244,184,96,.3);animation:mpt-ui-in var(--mpt-dur-fast) var(--mpt-ease) both}
.mpt-done-copy{display:flex;flex-direction:column;gap:8px;min-width:0}
.mpt-done-kicker{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--mpt-a2)}
.mpt-done-kicker .mpt-picon{width:12px;height:12px;fill:currentColor}
.mpt-done-title{font-size:26px;font-weight:650;letter-spacing:-.025em;line-height:1.1}
.mpt-done-prompt{font-size:13.5px;color:var(--mpt-mute);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.mpt-done-actions{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
.mpt-done[data-brief-ready="true"]{grid-template-columns:minmax(0,1fr);align-items:stretch}
.mpt-finished-steps{display:grid;gap:8px;min-width:0}
.mpt-finished-step{display:grid;grid-template-columns:16px minmax(0,1fr);align-items:start;gap:10px;padding:10px;border-radius:12px;background:rgba(24,24,28,.88);box-shadow:inset 0 0 0 1px rgba(255,255,255,.09)}
.mpt-finished-step .mpt-step-mark{margin-top:2px}
.mpt-finished-title{font-size:12px;font-weight:650;color:#f2f2f5}
.mpt-finished-output{margin-top:3px;font-size:12px;line-height:1.45;color:#c9c9d1;white-space:pre-wrap;overflow-wrap:anywhere}
.mpt-result{width:100%;padding:14px 16px;border-radius:14px;background:rgba(20,20,24,.92);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1)}
.mpt-result-item{padding:12px 0;border-bottom:1px solid rgba(255,255,255,.08)}
.mpt-result-item:last-child{border-bottom:0}
.mpt-result-label{display:flex;align-items:center;gap:8px}
.mpt-result-label strong{font-size:14px;color:#f2f2f5}
.mpt-result-status{display:inline-flex;align-items:center;gap:4px;margin-bottom:3px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#79e2a8}
.mpt-result-status[data-status="assumption"]{color:#ffd166}
.mpt-result-status[data-status="unverified"]{color:#ff8585}
.mpt-result-item p{margin-top:5px;font-size:14px;line-height:1.6;color:#e0e0e6}
.mpt-result-item blockquote{margin-top:5px;font-size:13px;line-height:1.55;color:#b8bac4}
.mpt-result-link{width:100%;overflow-wrap:anywhere;font-size:14px;line-height:1.5;color:#d0d1d9}
.mpt-result-link a{color:var(--mpt-a2);text-decoration:underline;text-underline-offset:3px}
.mpt-acceptance{width:100%;padding:12px;border:1px solid rgba(255,255,255,.12);border-radius:14px;background:rgba(20,20,24,.72)}
.mpt-acceptance h2{font-size:14px;font-weight:700;color:#f2f2f5}
.mpt-acceptance>p{margin:5px 0 10px;font-size:12px;color:#c1c3cc}
.mpt-acceptance-item{display:flex;gap:9px;align-items:flex-start;padding:8px 0;border-top:1px solid rgba(255,255,255,.07);cursor:pointer}
.mpt-acceptance-item input{margin-top:2px;accent-color:var(--mpt-a2)}
.mpt-acceptance-item span{display:grid;gap:3px}
.mpt-acceptance-item strong{font-size:13px;line-height:1.5;font-weight:550;color:#e6e6eb}
.mpt-acceptance-item input:checked+span strong{text-decoration:line-through;color:#9b9da6}
.mpt-acceptance-item small{font-size:12px;line-height:1.5;color:#b8bac4}
.mpt-follow-up{width:100%;padding:12px;border:1px solid rgba(255,255,255,.12);border-radius:14px;background:rgba(20,20,24,.72)}
.mpt-follow-up h2{font-size:14px;font-weight:700;color:#f2f2f5}
.mpt-follow-up>p{margin:5px 0 10px;font-size:12px;color:#c1c3cc}
.mpt-follow-up-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.mpt-follow-up-actions a{color:#d9eaff!important;text-decoration:underline;text-underline-offset:3px}
.mpt-device{width:150px;padding:10px;border-radius:20px;background:linear-gradient(180deg,#17171b,#0f0f12);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 16px 40px rgba(0,0,0,.5);display:flex;flex-direction:column;gap:7px;transform:rotate(3deg)}
.mpt-device[data-kind="screen"]{width:210px;border-radius:14px;transform:rotate(-2deg)}
.mpt-device-top{display:flex;align-items:center;gap:6px;font-size:10px;font-weight:600;color:#ececef;white-space:nowrap;overflow:hidden}
.mpt-device-top i{width:12px;height:12px;border-radius:4px;flex:none;background:linear-gradient(160deg,var(--mpt-a1),var(--mpt-a3))}
.mpt-device-hero{height:46px;border-radius:9px;background:linear-gradient(120deg,var(--mpt-a3),var(--mpt-a1) 60%,rgba(255,255,255,.8));opacity:.85}
.mpt-device-row{display:flex;align-items:center;gap:6px}
.mpt-device-row i{width:16px;height:16px;border-radius:5px;background:rgba(255,255,255,.12);flex:none}
.mpt-device-row span{height:6px;flex:1;border-radius:3px;background:linear-gradient(90deg,rgba(255,255,255,.08),rgba(255,255,255,.2),rgba(255,255,255,.08));background-size:200% 100%;animation:mpt-shim 1.8s linear infinite}
.mpt-device-row:nth-child(4) span{width:70%;flex:none}
@keyframes mpt-shim{to{background-position:-200% 0}}
.mpt-device-tabs{display:flex;justify-content:space-around;padding-top:6px;border-top:1px solid rgba(255,255,255,.08)}
.mpt-device-tabs i{width:10px;height:10px;border-radius:3px;background:rgba(255,255,255,.18)}
.mpt-device-tabs i:first-child{background:var(--mpt-a2)}

.mpt-cue{position:absolute;left:50%;bottom:26px;width:40px;height:40px;margin-left:-20px;border-radius:12px;display:grid;place-items:center;color:rgba(255,255,255,.7);transition:color .2s,background .2s,transform var(--mpt-dur-fast) var(--mpt-ease)}
.mpt-cue .mpt-picon{width:14px;height:14px;fill:currentColor;animation:mpt-bob 2s cubic-bezier(.45,0,.55,1) infinite}
.mpt-cue:active{color:#fff;background:rgba(255,255,255,.1);transform:scale(.94)}
@keyframes mpt-bob{50%{transform:translateY(5px)}}

.mpt-section{position:relative;z-index:1;padding:clamp(96px,16svh,170px) clamp(16px,4vw,40px)}
.mpt-pricing{padding-bottom:clamp(56px,9svh,110px)}
.mpt-inner{width:min(1140px,100%);margin:0 auto;container-type:inline-size}
.mpt-sec-head{display:flex;flex-direction:column;align-items:center;text-align:center;gap:18px;margin-bottom:clamp(44px,7svh,72px)}
.mpt-kicker{display:inline-flex;align-items:center;gap:8px;height:28px;padding:0 12px;border-radius:999px;font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:#d8d8dd;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.mpt-kicker i{width:6px;height:6px;border-radius:1.5px;background:var(--mpt-a2);box-shadow:0 0 10px var(--mpt-a2)}
.mpt-h2{color:#fff;filter:drop-shadow(0 4px 20px rgba(0,0,0,.45))}
.mpt-sec-title{width:min(calc(var(--mpt-pxs) * .8 * var(--w)),100cqi)}
.mpt-lede{max-width:54ch;font-size:clamp(15px,1.25vw,17px);color:#c4c4cb;text-shadow:0 1px 12px rgba(0,0,0,.5)}

.mpt-glass{--mx:50%;--my:50%;position:relative;border-radius:22px;background:radial-gradient(360px circle at var(--mx) var(--my),rgba(255,255,255,.09),transparent 60%),linear-gradient(180deg,rgba(255,255,255,.075),rgba(255,255,255,.03)),rgba(12,12,16,.46);backdrop-filter:blur(20px) saturate(140%);-webkit-backdrop-filter:blur(20px) saturate(140%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),inset 0 1px 0 rgba(255,255,255,.12),0 20px 50px rgba(0,0,0,.28);transform-style:preserve-3d;will-change:transform;transition:transform var(--mpt-dur-fast) var(--mpt-ease),box-shadow var(--mpt-dur-fast) var(--mpt-ease)}
.mpt-glass[data-pressed="true"]{transform:scale(.986);box-shadow:inset 0 0 0 1px rgba(214,228,255,.24),inset 0 1px 0 rgba(255,255,255,.2),0 14px 36px rgba(0,0,0,.38)}
.mpt-composer[data-pressed="true"]{box-shadow:inset 0 0 0 1px rgba(214,228,255,.24),inset 0 1px 0 rgba(255,255,255,.14),0 20px 60px rgba(0,0,0,.55)}
.mpt-features-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.mpt-feature{padding:26px 24px 28px;display:flex;flex-direction:column;gap:10px;min-height:220px}
.mpt-feature h3{font-size:18px;font-weight:600;letter-spacing:-.015em;margin-top:10px}
.mpt-feature p{font-size:14.5px;line-height:1.6;color:#c9cad1}
.mpt-feature-num{position:absolute;top:22px;right:22px;font-size:12px;font-variant-numeric:tabular-nums;color:rgba(255,255,255,.32);letter-spacing:.06em}
.mpt-feature-icon{width:46px;height:46px;border-radius:13px;display:grid;place-items:center;background:linear-gradient(160deg,rgba(255,255,255,.16),rgba(255,255,255,.04));box-shadow:inset 0 0 0 1px rgba(255,255,255,.14),inset 0 1px 0 rgba(255,255,255,.2)}
.mpt-feature-icon .mpt-picon{width:20px;height:20px;fill:#fff;transition:fill .3s,transform .5s cubic-bezier(.16,1,.3,1)}
.mpt-feature[data-pressed="true"] .mpt-feature-icon .mpt-picon{fill:var(--mpt-a2);transform:scale(1.12)}

.mpt-cycle{position:relative;display:inline-grid;grid-template-columns:1fr 1fr;padding:4px;border-radius:13px;background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.mpt-cycle button{position:relative;z-index:1;height:34px;padding:0 16px;border-radius:9px;font-size:13.5px;font-weight:550;color:#a6a6ad;transition:color .3s}
.mpt-cycle button[aria-pressed="true"]{color:#fff}
.mpt-cycle em{font-style:normal;font-size:11.5px;color:var(--mpt-a2);margin-left:4px}
.mpt-cycle-pill{position:absolute;top:4px;left:4px;width:calc(50% - 4px);height:34px;border-radius:9px;background:rgba(255,255,255,.12);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12);transition:transform .5s cubic-bezier(.16,1,.3,1)}
.mpt-cycle[data-yearly="true"] .mpt-cycle-pill{transform:translateX(100%)}
.mpt-plans{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:1fr;gap:16px;align-items:stretch}
.mpt-plan{padding:28px 26px;display:flex;flex-direction:column;gap:14px}
.mpt-plan[data-featured]{background:radial-gradient(360px circle at var(--mx) var(--my),rgba(255,255,255,.12),transparent 60%),linear-gradient(180deg,rgba(255,255,255,.11),rgba(255,255,255,.045));box-shadow:inset 0 0 0 1px rgba(255,255,255,.18),inset 0 1px 0 rgba(255,255,255,.2),0 0 0 1px var(--mpt-glow),0 30px 80px rgba(0,0,0,.35),0 0 60px -20px var(--mpt-glow)}
.mpt-plan-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.mpt-plan h3{font-size:19px;font-weight:600;letter-spacing:-.015em}
.mpt-badge{font-size:11px;font-weight:650;letter-spacing:.04em;padding:4px 9px;border-radius:999px;color:var(--mpt-ink);background:linear-gradient(160deg,var(--mpt-a1),var(--mpt-a2))}
.mpt-plan-blurb{font-size:14px;color:#c6c7cf;min-height:2.6em;flex:1}
.mpt-price{display:flex;align-items:flex-end;gap:10px;margin:6px 0 4px}
.mpt-price-num{font-size:clamp(40px,4.4vw,52px);font-weight:650;letter-spacing:-.04em;line-height:1;font-variant-numeric:tabular-nums}
.mpt-price-per{display:flex;flex-direction:column;font-size:13px;color:#b8b8bf;line-height:1.3;padding-bottom:4px}
.mpt-price-per small{font-size:11.5px;color:var(--mpt-dim)}
.mpt-plan-cta{width:100%;height:44px}
.mpt-plan-list{display:grid;gap:10px;margin-top:8px;padding-top:18px;border-top:1px solid rgba(255,255,255,.08)}
.mpt-plan-list li{display:flex;align-items:center;gap:10px;font-size:14px;color:#cfd0d6}
.mpt-plan-list .mpt-picon{width:12px;height:12px;fill:var(--mpt-a2);flex:none}

.mpt-foot{position:relative;z-index:1;padding:clamp(60px,10svh,110px) clamp(16px,4vw,40px) 36px;background:linear-gradient(180deg,transparent,rgba(5,5,6,.75) 40%)}
.mpt-foot-mark{display:flex;justify-content:center;color:rgba(255,255,255,.92);margin-bottom:clamp(40px,7svh,70px)}
.mpt-foot-mark .mpt-ptext{width:min(100%,980px)}
.mpt-foot-row{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding-top:22px;border-top:1px solid rgba(255,255,255,.08);font-size:13.5px;color:var(--mpt-mute)}
.mpt-foot-brand{display:inline-flex;align-items:center;gap:10px}
.mpt-mark-sm{width:22px;height:22px}
.mpt-foot-links{display:flex;gap:20px}
.mpt-foot-links button{color:var(--mpt-mute);transition:color .2s}
.mpt-foot-links button:active{color:#fff}

@media (hover:hover) and (pointer:fine){
.mpt-brand:hover .mpt-mark{transform:rotate(-8deg) scale(1.06)}
.mpt-link:hover{color:#fff}
.mpt-cta:hover{filter:brightness(1.18)}
.mpt-file button:hover{background:rgba(255,255,255,.1);color:#fff}
.mpt-chip:hover{color:#d4d4d8;background:linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,.07))}
.mpt-model:hover{background:rgba(255,255,255,.07);color:#fff}
.mpt-menu-item:hover{background:rgba(255,255,255,.08)}
.mpt-attach:hover{color:#fff;background:rgba(255,255,255,.07)}
.mpt-send:hover{transform:scale(1.07)}
.mpt-missing-chip:hover{color:#fff;background:rgba(255,255,255,.14);box-shadow:inset 0 0 0 1px rgba(169,220,255,.45),0 6px 18px rgba(0,0,0,.32)}
.mpt-ghost:hover{background:rgba(255,255,255,.13)}
.mpt-solid:hover{filter:brightness(1.06)}
.mpt-cue:hover{color:#fff;background:rgba(255,255,255,.06)}
.mpt-feature:hover .mpt-feature-icon .mpt-picon{fill:var(--mpt-a2);transform:scale(1.12)}
.mpt-foot-links button:hover{color:#fff}
}

@media (max-width:980px){
.mpt-features-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.mpt-plans{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:760px){
.mpt-links,.mpt-bar>.mpt-cta{display:none}
.mpt-burger{display:grid}
.mpt-bar{height:64px}
.mpt-sheet{display:grid;position:absolute;top:70px;left:14px;right:14px;grid-template-rows:0fr;transition:grid-template-rows .4s cubic-bezier(.16,1,.3,1);pointer-events:none}
.mpt-sheet[data-open="true"]{grid-template-rows:1fr;pointer-events:auto}
.mpt-sheet-inner{overflow:hidden;min-height:0}
.mpt-sheet-panel{display:grid;gap:4px;padding:12px;border-radius:18px;background:rgba(20,20,24,.92);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 20px 50px rgba(0,0,0,.5)}
.mpt-sheet .mpt-link{text-align:left;padding:12px;font-size:16px}
.mpt-cta-wide{width:100%;margin-top:6px}
.mpt-header.is-scrolled .mpt-bar,.mpt-sheet-panel{backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.mpt-glass{will-change:auto;transform-style:flat;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.mpt-hero{padding:84px 22px 88px;gap:30px;--mpt-pxs:5.6px}
.mpt-h1 .mpt-ptext{width:min(calc(var(--mpt-pxs) * var(--w)),calc(min(100cqi - 44px,1100px) * var(--w) / var(--wmax)))}
.mpt-section{padding-inline:22px}
.mpt-sec-title{width:min(calc(var(--mpt-pxs) * .8 * var(--w)),calc(100cqi - 24px))}
.mpt-composer{padding:18px 14px 14px 18px;border-radius:22px;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
.mpt-tools{flex-direction:column;align-items:stretch;gap:14px;margin-top:16px}
.mpt-right{justify-content:flex-end}
.mpt-model-wrap{margin-right:auto}
.mpt-menu{left:0;right:auto;transform-origin:10% 100%}
.mpt-missing-chip{min-height:36px;padding:0 14px}
.mpt-compare-handle{width:44px}
.mpt-features-grid{grid-template-columns:minmax(0,1fr)}
.mpt-plans{grid-template-columns:minmax(0,1fr);max-width:520px;margin:0 auto}
.mpt-plan{padding:22px 20px}
.mpt-feature{min-height:0}
.mpt-done{grid-template-columns:1fr}
.mpt-done-actions .mpt-ghost,.mpt-done-actions .mpt-solid{min-height:42px}
.mpt-foot-links{flex-wrap:wrap;gap:14px 20px}
.mpt-foot-links button{min-height:36px;padding:4px 2px}
.mpt-root :where(button){touch-action:manipulation}
.mpt-device{justify-self:center}
.mpt-hint{display:none}
}
@media (max-width:420px){
.mpt-chip{height:34px;padding:0 10px 0 9px;font-size:12.5px}
.mpt-input,.mpt-ph{font-size:16px}
}

.mpt-root[data-motion="reduced"] *{animation:none;transition-duration:.01ms}
@media (prefers-reduced-motion:reduce){
.mpt-root *{animation:none;transition-duration:.01ms}
}
`

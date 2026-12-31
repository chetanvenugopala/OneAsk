export type RefinedBrief = {
  goal: string
  context: string
  requirements: string[]
  output_format: string
  open_questions: string[]
  refined_prompt: string
}

export type RefineResponse = {
  original: string
  result: RefinedBrief
  generated_at: string
}

export type RefineApiError = {
  code: string
  message: string
  status: number
  retryable: boolean
}

const DEFAULT_TIMEOUT_MS = 30_000
const CONFIGURED_API_BASE_URL = import.meta.env?.VITE_ONEASK_API_URL || ""

export function refineEndpoint(baseUrl = CONFIGURED_API_BASE_URL): string {
  return `${baseUrl.replace(/\/+$/, "")}/api/refine`
}

export function formatBriefMarkdown(original: string, result: RefinedBrief): string {
  const parts: string[] = []
  parts.push("# OneAsk Brief")
  if (result.refined_prompt.trim()) {
    parts.push(result.refined_prompt.trim())
  } else {
    if (result.goal) parts.push(`## Goal\n${result.goal}`)
    if (result.context) parts.push(`## Context\n${result.context}`)
    if (result.requirements.length) parts.push(`## Requirements\n${result.requirements.map((r) => `- ${r}`).join("\n")}`)
    if (result.output_format) parts.push(`## Output format\n${result.output_format}`)
    if (result.open_questions.length) parts.push(`## Open questions\n${result.open_questions.map((q) => `- ${q}`).join("\n")}`)
  }
  parts.push(`## Original notes\n> ${original.replace(/\r?\n/g, "\n> ")}`)
  return parts.join("\n\n") + "\n"
}

export async function refinePrompt(
  prompt: string,
  options: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<RefineResponse> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const controller = new AbortController()
  let timedOut = false
  const timer = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  const onExternalAbort = () => controller.abort()
  if (options.signal) {
    if (options.signal.aborted) {
      window.clearTimeout(timer)
      controller.abort()
    } else {
      options.signal.addEventListener("abort", onExternalAbort, { once: true })
    }
  }

  try {
    const res = await fetch(refineEndpoint(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt }),
      signal: controller.signal,
    })

    let payload: unknown = null
    try {
      payload = await res.json()
    } catch {
      payload = null
    }

    if (!res.ok) {
      const errObj = (payload as { error?: { code?: string; message?: string } } | null)?.error
      const err: RefineApiError = {
        code: errObj?.code || `http_${res.status}`,
        message:
          errObj?.message ||
          (res.status === 502 || res.status === 503 || res.status === 504
            ? "The AI refinement backend is unreachable or not configured. Start the Ruby backend with OPENAI_API_KEY and try again."
            : "Could not refine the brief right now. Please try again."),
        status: res.status,
        retryable: res.status >= 500 || res.status === 429 || res.status === 408,
      }
      throw err
    }

    const data = payload as Partial<RefineResponse> | null
    if (!data || !data.result || typeof data.result.refined_prompt !== "string") {
      const err: RefineApiError = {
        code: "invalid_response",
        message: "The server returned an unexpected brief format.",
        status: 502,
        retryable: true,
      }
      throw err
    }
    return {
      original: typeof data.original === "string" ? data.original : prompt,
      result: {
        goal: String(data.result.goal ?? ""),
        context: String(data.result.context ?? ""),
        requirements: Array.isArray(data.result.requirements) ? data.result.requirements.map(String) : [],
        output_format: String(data.result.output_format ?? ""),
        open_questions: Array.isArray(data.result.open_questions) ? data.result.open_questions.map(String) : [],
        refined_prompt: data.result.refined_prompt,
      },
      generated_at: typeof data.generated_at === "string" ? data.generated_at : new Date().toISOString(),
    }
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && "retryable" in err) throw err
    if (timedOut) {
      const timeoutErr: RefineApiError = {
        code: "timeout",
        message: "Refinement took too long and timed out. Please try again.",
        status: 504,
        retryable: true,
      }
      throw timeoutErr
    }
    if ((err as { name?: string })?.name === "AbortError") throw err
    const networkErr: RefineApiError = {
      code: "network_error",
      message: "Could not reach the OneAsk backend. Check the API URL and server availability, then try again.",
      status: 0,
      retryable: true,
    }
    throw networkErr
  } finally {
    window.clearTimeout(timer)
    options.signal?.removeEventListener("abort", onExternalAbort)
  }
}

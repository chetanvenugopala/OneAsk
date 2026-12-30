import * as React from "react"
import "./client-questionnaire.css"

type ClientQuestion = {
  key: string
  label: string
  prompt: string
  choices: string[]
}

type PendingApproval = {
  key: string
  label: string
  value: string
}

type ClientView = {
  brief_id: string
  status: string
  complete: boolean
  question: ClientQuestion | null
  pending_approvals: PendingApproval[]
}

const API_BASE_URL = (import.meta.env.VITE_ONEASK_API_URL || "").replace(/\/+$/, "")

async function readJson(response: Response): Promise<Record<string, unknown>> {
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new Error("The server returned an unreadable response. Please try again.")
  }
  if (!response.ok) {
    const error = typeof payload === "object" && payload !== null && "error" in payload
      ? (payload as { error?: { message?: unknown } }).error
      : null
    throw new Error(typeof error?.message === "string" ? error.message : `Request failed (${response.status}).`)
  }
  if (typeof payload !== "object" || payload === null) throw new Error("The server returned an invalid response.")
  return payload as Record<string, unknown>
}

function isClientView(value: unknown): value is ClientView {
  if (typeof value !== "object" || value === null) return false
  const view = value as Partial<ClientView>
  return typeof view.brief_id === "string" &&
    typeof view.status === "string" &&
    typeof view.complete === "boolean" &&
    Array.isArray(view.pending_approvals) &&
    (view.question === null || (
      typeof view.question === "object" &&
      view.question !== null &&
      typeof view.question.key === "string" &&
      typeof view.question.label === "string" &&
      typeof view.question.prompt === "string" &&
      Array.isArray(view.question.choices) &&
      view.question.choices.every((choice) => typeof choice === "string")
    ))
}

export default function ClientQuestionnaire({ token }: { token: string }) {
  const [view, setView] = React.useState<ClientView | null>(null)
  const [answer, setAnswer] = React.useState("")
  const [correction, setCorrection] = React.useState("")
  const [correctingKey, setCorrectingKey] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState("")

  const load = React.useCallback(async (signal?: AbortSignal) => {
    setError("")
    const response = await fetch(`${API_BASE_URL}/api/client-links/${encodeURIComponent(token)}`, { signal })
    const payload = await readJson(response)
    if (!isClientView(payload)) throw new Error("The client link returned an invalid questionnaire.")
    setView(payload)
    setAnswer("")
  }, [token])

  React.useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
      .catch((cause) => {
        if (cause instanceof Error && cause.name === "AbortError") return
        setError(cause instanceof Error ? cause.message : "Could not load this questionnaire.")
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [load])

  const submitAnswer = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!view?.question || !answer.trim() || saving) return
    setSaving(true)
    setError("")
    try {
      const response = await fetch(`${API_BASE_URL}/api/client-links/${encodeURIComponent(token)}/answers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: view.question.key, answer: answer.trim() }),
      })
      const payload = await readJson(response)
      if (!isClientView(payload.client_view)) throw new Error("The answer was saved, but the next question could not be loaded.")
      setView(payload.client_view)
      setAnswer("")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your answer.")
    } finally {
      setSaving(false)
    }
  }

  const approveAssumption = async (item: PendingApproval, approved: boolean, correctedValue?: string) => {
    if (saving || !view) return
    setSaving(true)
    setError("")
    try {
      const response = await fetch(`${API_BASE_URL}/api/client-links/${encodeURIComponent(token)}/approvals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(correctedValue === undefined
          ? { key: item.key, approved }
          : { key: item.key, correction: correctedValue.trim() }),
      })
      const payload = await readJson(response)
      if (!isClientView(payload.client_view)) throw new Error("Your response was saved, but the questionnaire could not be refreshed.")
      setView(payload.client_view)
      setCorrectingKey(null)
      setCorrection("")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your response.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="client-page">
      <section className="client-card" aria-labelledby="client-title">
        <a className="client-brand" href="/">OneAsk<span>.</span></a>
        <p className="client-eyebrow">CLIENT QUESTIONNAIRE</p>
        <h1 id="client-title">Let’s make sure we’ve got it right.</h1>
        <p className="client-intro">A few quick answers will help your project team prepare a clear brief.</p>

        {loading ? (
          <p className="client-state" role="status">Loading your questions…</p>
        ) : error && !view ? (
          <div className="client-state client-error" role="alert">{error}</div>
        ) : view ? (
          <>
            {view.question ? (
              <form className="client-question" onSubmit={submitAnswer}>
                <p className="client-progress">NEXT QUESTION · {view.question.label}</p>
                <label htmlFor="client-answer">{view.question.prompt}</label>
                <div className="client-choices">
                  {view.question.choices.map((choice) => (
                    <button
                      type="button"
                      key={choice}
                      className={answer === choice ? "client-choice is-selected" : "client-choice"}
                      aria-pressed={answer === choice}
                      onClick={() => setAnswer(choice)}
                    >
                      {choice}
                    </button>
                  ))}
                </div>
                <textarea
                  id="client-answer"
                  value={answer}
                  maxLength={2000}
                  onChange={(event) => setAnswer(event.target.value)}
                  placeholder="Or write your own answer…"
                  rows={3}
                />
                <button className="client-submit" type="submit" disabled={!answer.trim() || saving}>
                  {saving ? "Saving…" : "Save and continue"}
                </button>
              </form>
            ) : null}

            {view.pending_approvals.length > 0 && (
              <section className="client-approvals" aria-labelledby="approval-title">
                <h2 id="approval-title">Please review these assumptions</h2>
                {view.pending_approvals.map((item) => (
                  <article className="client-assumption" key={item.key}>
                    <strong>{item.label}</strong>
                    <p>{item.value}</p>
                    <div className="client-approval-actions">
                      <button type="button" disabled={saving} onClick={() => approveAssumption(item, true)}>That’s right</button>
                      <button type="button" disabled={saving} onClick={() => {
                        setCorrectingKey(item.key)
                        setCorrection("")
                      }}>Not quite</button>
                    </div>
                    {correctingKey === item.key && (
                      <form className="client-correction" onSubmit={(event) => {
                        event.preventDefault()
                        if (correction.trim()) void approveAssumption(item, false, correction)
                      }}>
                        <label htmlFor={`correction-${item.key}`}>What should we change this to?</label>
                        <textarea
                          id={`correction-${item.key}`}
                          value={correction}
                          maxLength={2000}
                          onChange={(event) => setCorrection(event.target.value)}
                          rows={3}
                        />
                        <button className="client-submit" type="submit" disabled={!correction.trim() || saving}>
                          {saving ? "Sending…" : "Send correction"}
                        </button>
                      </form>
                    )}
                  </article>
                ))}
              </section>
            )}

            {view.complete && view.pending_approvals.length === 0 && (
              <p className="client-state client-complete" role="status">Thanks — your answers are all in.</p>
            )}
            {error && <p className="client-inline-error" role="alert">{error}</p>}
          </>
        ) : null}
      </section>
    </main>
  )
}

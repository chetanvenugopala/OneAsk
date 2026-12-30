export function clientQuestionnaireUrl(origin: string, token: string): string {
  const url = new URL("/", origin)
  url.searchParams.set("client_token", token)
  return url.toString()
}

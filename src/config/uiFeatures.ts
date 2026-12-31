export const UI_FEATURES = {
  /** 1. Glass chips below the chat box for missing brief details (+ Budget, + Timeline, + Audience, + Goal). */
  missingInfoChips: true,
  /** 2. Slim pixel clarity meter beside the chat box using the same keyword checks as the chips. */
  vaguenessMeter: true,
  /** 3. Brief (<1s) mosaic square break-apart transition when analysis starts. */
  pixelMorph: true,
  /** 4. Before/after slider comparing original prompt with the generated brief from /api/refine. */
  beforeAfterSlider: true,
  /** 5. Subtle cursor proximity glow and typing ripple across the WebGL mosaic background. */
  reactiveMosaic: true,
  /** 6. Interactive acceptance checklist box below the extracted brief result. */
  showAcceptanceChecklist: false,
  /** 7. Share-ready client follow-up message box below the extracted brief result. */
  showClientFollowUp: false,
  /** 8. Copy client link button in the completed brief action bar. */
  showCopyClientLink: false,
} as const

export type UIFeatureFlags = { [K in keyof typeof UI_FEATURES]: boolean }

/** Returns the active UI feature flags with optional per-instance overrides. */
export function resolveUiFeatures(overrides?: Partial<UIFeatureFlags>): UIFeatureFlags {
  return overrides ? { ...UI_FEATURES, ...overrides } : { ...UI_FEATURES }
}

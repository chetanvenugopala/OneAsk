export const UI_FEATURES = {
  /** 1. Glass chips below the chat box for missing brief details (+ Budget, + Timeline, + Audience, + Goal). */
  missingInfoChips: true,
  /** 2. Slim pixel clarity meter beside the chat box using the same keyword checks as the chips. */
  vaguenessMeter: true,
  /** 3. Brief (<1s) mosaic square break-apart transition when analysis starts. */
  pixelMorph: true,
  /** 4. Before/after slider comparing original prompt with the generated brief.
   *  Disabled: the existing frontend demo has no real analyzed brief output to compare against. */
  beforeAfterSlider: false,
  /** 5. Subtle cursor proximity glow and typing ripple across the WebGL mosaic background. */
  reactiveMosaic: true,
} as const

export type UIFeatureFlags = { [K in keyof typeof UI_FEATURES]: boolean }

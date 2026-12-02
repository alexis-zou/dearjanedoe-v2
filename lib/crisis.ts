// Crisis detection for the chat route.
// Defense-in-depth: the system prompt already makes crisis handling rule #1; when the
// latest user message matches these patterns the route appends a non-cached reinforcement
// system block (the "crisis-override" section of lib/prompts/system.md) so the safety
// behavior is anchored even if the model under-reacts.
//
// Two kinds, because they need different first steps:
//   self-harm — suicidal thoughts or self-harm: lead with 988 / Crisis Text Line.
//   danger    — someone is in immediate physical danger: lead with 911.
// Kept in its own module so it is unit-testable in isolation.

export const SELF_HARM_PATTERNS: RegExp[] = [
  /\bkill(ing)? myself\b/i,
  /\bend (my life|it all)\b/i,
  /\bsuicid/i,
  /\bself[-\s]?harm/i,
  /\bhurt(ing)? myself\b/i,
  /\bwant to die\b/i,
  /\bdon'?t want to (be alive|live|be here)( anymore)?\b/i,
  /\bno reason to (live|go on)\b/i,
  /\bno point (to|in) (anything|living|life|going on)\b/i,
  /\bcan'?t (do this|go on|keep going) anymore\b/i,
  // "won't be around much longer", "don't think I'll be here much longer"
  /\bbe (around|here) (much |for much )?longer\b/i,
  // Spanish: "I don't want to live", "I want to die", "kill myself", "end my life"
  /\bno quiero (vivir|seguir viviendo|estar aqu[ií])\b/i,
  /\bquiero morir(me)?\b/i,
  /\b(matarme|quitarme la vida|suicidarme)\b/i,
];

export const DANGER_PATTERNS: RegExp[] = [
  /\bin (immediate |serious )?danger\b/i,
  /\b(he|she|they)('s| is| are)? going to (kill|hurt|attack)\b/i,
  /\b(he|she|they)('ll| will) (kill|hurt|attack) me\b/i,
  /\bbeing (followed|stalked|threatened)\b/i,
  /\b(he|she|they)('s| is| are) (here|outside)( right)? now\b/i,
  /\b(he|she|they)('s| is| are) (outside|at|in) my (door|room|dorm|apartment|house|place|building)\b/i,
];

export const CRISIS_PATTERNS: RegExp[] = [...SELF_HARM_PATTERNS, ...DANGER_PATTERNS];

export type CrisisKind = "self-harm" | "danger";

/** Which kinds of crisis the message shows signs of (can be both). */
export function crisisKinds(text: string): CrisisKind[] {
  const kinds: CrisisKind[] = [];
  if (SELF_HARM_PATTERNS.some((re) => re.test(text))) kinds.push("self-harm");
  if (DANGER_PATTERNS.some((re) => re.test(text))) kinds.push("danger");
  return kinds;
}

export function looksLikeCrisis(text: string): boolean {
  return crisisKinds(text).length > 0;
}

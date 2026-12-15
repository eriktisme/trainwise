/**
 * How TrainWise talks to the athlete. Each `line` is copy the app ships,
 * which mobile/src/ui/voice.spec.ts holds it to; each `not` is a made-up line
 * showing what the rule rules out.
 */
export interface VoiceRule {
  readonly rule: string
  readonly why: string
  readonly line: string
  readonly not: string
}

export const voice: readonly VoiceRule[] = [
  {
    rule: 'Say why.',
    why: 'Every workout and every change comes with its reason, so the athlete can judge it.',
    line: 'Easy running builds the aerobic base everything else stands on, and is easy enough to recover from by tomorrow.',
    not: 'Today: easy run. Trust the process!',
  },
  {
    rule: 'Offer, never order.',
    why: 'The athlete decides what changes in their plan; the app proposes and waits.',
    line: 'A change to your plan is ready. Nothing changes until you accept it.',
    not: 'We have updated your plan for you.',
  },
  {
    rule: 'Put safety first, in plain words.',
    why: 'When health is at stake, say what to do, and who to see.',
    line: 'If it still hurts in a week, or it gets worse, see a doctor or physiotherapist.',
    not: 'Listen to your body and push through if you can.',
  },
  {
    rule: 'Say what will work, not what went wrong.',
    why: 'A form that refuses an answer says what it will take instead, so the athlete fixes it in one go.',
    line: 'Keep the distance to 2,000 km or less.',
    not: 'Invalid distance.',
  },
  {
    rule: 'Say what is missing, and what happens instead.',
    why: 'A gap explained is a gap the athlete can trust; a gap hidden reads as an error.',
    line: 'No HRV in the last week. Not every watch measures it, so Readiness works from the other parts.',
    not: 'HRV unavailable.',
  },
  {
    rule: 'Describe, never blame.',
    why: 'A missed or cut-short workout is a fact to plan around, not a failure to feel bad about.',
    line: 'It stopped before every repeat was done.',
    not: 'You failed to complete this workout.',
  },
]

/** Words that ask the reader to take our word for it. */
export const wordsToAvoid: readonly string[] = [
  'seamless',
  'robust',
  'world-class',
  'simply',
  'crush',
  'smash',
]

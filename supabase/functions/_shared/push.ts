export const EVENTS = [
  'submission_pending',
  'submission_decided',
  'redemption_pending',
  'redemption_decided',
  'photo_pending',
  'photo_decided',
] as const
export type PushEvent = (typeof EVENTS)[number]

/** Push services answer 404/410 when a subscription no longer exists. */
export const isGone = (status: number) => status === 404 || status === 410

// Turns error codes from the API into words a parent or kid understands.
const MESSAGES = {
  invalid_login: 'Wrong username or PIN',
  invalid_code: "That family code isn't valid.",
  invalid_invite: 'That invite has expired or was already used.',
  already_in_family: "You're already in a family.",
  parents_only: 'Only a parent can do that.',
  kids_only: 'Only kids can do that.',
  not_assigned: "That chore isn't yours.",
  not_today: 'You can only do today’s chores.',
  already_submitted: 'You already sent this one.',
  not_enough_stars: "You don't have enough stars for that yet.",
  upload_failed: 'Upload failed, try again',
  network: 'No connection. Check your internet and try again.',
  username_taken: 'That username is taken',
  invalid_username: 'Usernames are 3–20 letters, numbers, or _',
  invalid_pin: 'PIN must be at least 6 digits',
  name_required: 'Please enter a name',
  note_required: 'Please add a note',
  nothing_owed: 'Nothing is owed right now.',
  kid_required: 'Pick which kid did it.',
  invalid_status: "That can't be done to this chore right now.",
  not_pending: 'Someone already handled this.',
  invalid_amount: 'Enter an amount above zero.',
  already_done: "This chore was already done, so its date can't change. Make a new chore instead.",
}

export function friendly(err) {
  const code = err?.message ?? String(err)
  if (code.startsWith('already_taken:')) return `Already taken by ${code.slice('already_taken:'.length)}`
  return MESSAGES[code] ?? 'Something went wrong. Please try again.'
}

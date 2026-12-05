import { withTx, seedToday } from './harness.js'

async function pendingSubmission(db, extraParent = true) {
  const { fam, instanceId } = await seedToday(db, { stars: 2 })
  if (extraParent) {
    await db.asAdmin()
    const { id } = await db.one(`insert into auth.users(email) values ('sam@test.invalid') returning id`)
    await db.q(`insert into members(user_id, family_id, role, display_name) values ($1,$2,'parent','Sam')`, [id, fam.familyId])
    fam.parents.Sam = id
  }
  await db.as(fam.kids.Maya)
  const { id: sub } = await db.one(`select submit_chore($1, test_photo()) as id`, [instanceId])
  return { fam, instanceId, sub }
}

test('a pending submission notifies every parent and not the kid', async () => {
  await withTx(async (db) => {
    const { fam, sub } = await pendingSubmission(db)
    await db.asService()
    const rows = await db.q(`select user_id, title, body, url from notification_targets('submission_pending', $1) order by user_id`, [sub])
    expect(rows.map((r) => r.user_id).sort()).toEqual([fam.parents.Pat, fam.parents.Sam].sort())
    expect(rows[0]).toMatchObject({ title: 'Maya sent a photo', body: 'Make bed', url: '#/parent' })
  })
})

test('a decided submission notifies the kid', async () => {
  await withTx(async (db) => {
    const { fam, sub } = await pendingSubmission(db, false)
    await db.as(fam.parents.Pat)
    await db.q('select decide_submission($1, true)', [sub])
    await db.asService()
    expect(await db.q(`select user_id, title, body from notification_targets('submission_decided', $1)`, [sub])).toEqual([
      { user_id: fam.kids.Maya, title: 'Approved! +2 ⭐', body: 'Make bed' },
    ])
  })
})

test('a sent-back submission tells the kid why', async () => {
  await withTx(async (db) => {
    const { fam, sub } = await pendingSubmission(db, false)
    await db.as(fam.parents.Pat)
    await db.q(`select decide_submission($1, false, 'pillows')`, [sub])
    await db.asService()
    expect(await db.q(`select title, body from notification_targets('submission_decided', $1)`, [sub])).toEqual([
      { title: 'Sent back: Make bed', body: 'pillows' },
    ])
  })
})

test('redemption requests notify parents; decisions notify the kid', async () => {
  await withTx(async (db) => {
    const { fam } = await seedToday(db)
    await db.asAdmin()
    await db.q(`insert into star_ledger(family_id, kid_id, delta, reason, note) values ($1,$2,50,'adjustment','x')`, [fam.familyId, fam.kids.Maya])
    await db.as(fam.kids.Maya)
    const { id } = await db.one(`select request_redemption('cash', null, 20) as id`)
    await db.asService()
    expect(await db.q(`select user_id, title from notification_targets('redemption_pending', $1)`, [id])).toEqual([
      { user_id: fam.parents.Pat, title: 'Maya wants: Cash out $2.00' },
    ])
    await db.as(fam.parents.Pat)
    await db.q('select decide_redemption($1, true)', [id])
    await db.asService()
    expect(await db.q(`select user_id, title from notification_targets('redemption_decided', $1)`, [id])).toEqual([
      { user_id: fam.kids.Maya, title: 'Yes! Cash out $2.00' },
    ])
  })
})

test('users manage only their own push subscriptions; clients cannot call notification_targets', async () => {
  await withTx(async (db) => {
    const { fam, sub } = await pendingSubmission(db, false)
    await db.as(fam.kids.Maya)
    await db.q(`insert into push_subscriptions(user_id, endpoint, p256dh, auth) values ($1, 'https://push/1', 'k', 'a')`, [fam.kids.Maya])
    expect(await db.err(`insert into push_subscriptions(user_id, endpoint, p256dh, auth) values ($1, 'https://push/2', 'k', 'a')`, [fam.kids.Leo]))
      .toMatch(/row-level security/)
    await db.as(fam.kids.Leo)
    expect(await db.q('select * from push_subscriptions')).toEqual([])
    expect(await db.err(`select * from notification_targets('submission_pending', $1)`, [sub])).toMatch(/permission denied/)
  })
})

test('push_event maps row changes to notification events', async () => {
  await withTx(async (db) => {
    const ev = async (...a) => (await db.one('select push_event($1,$2,$3,$4) as e', a)).e
    expect(await ev('submissions', 'INSERT', null, 'pending')).toBe('submission_pending')
    expect(await ev('submissions', 'UPDATE', 'pending', 'approved')).toBe('submission_decided')
    expect(await ev('submissions', 'UPDATE', 'pending', 'rejected')).toBe('submission_decided')
    expect(await ev('submissions', 'UPDATE', 'approved', 'approved')).toBeNull()
    expect(await ev('redemptions', 'INSERT', null, 'pending')).toBe('redemption_pending')
    expect(await ev('redemptions', 'UPDATE', 'pending', 'declined')).toBe('redemption_decided')
  })
})

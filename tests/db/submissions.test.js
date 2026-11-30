import { withTx, seedToday, balance } from './harness.js'

const submit = (db, inst, path = 'f/k/p.jpg') => db.one('select submit_chore($1, $2) as id', [inst, path])
const status = async (db, inst) => {
  await db.asAdmin()
  return db.one('select status, claimed_by from chore_instances where id=$1', [inst])
}

test('approving a submission adds exactly the chore stars', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db, { stars: 3 })
    await db.as(fam.kids.Maya)
    const { id: sub } = await submit(db, instanceId)
    expect(await status(db, instanceId)).toEqual({ status: 'pending', claimed_by: fam.kids.Maya })
    await db.as(fam.parents.Pat)
    await db.q('select decide_submission($1, true)', [sub])
    expect((await status(db, instanceId)).status).toBe('approved')
    expect(await balance(db, fam.kids.Maya)).toBe(3)
  })
})

test('rejecting reopens the chore and keeps the rejected submission with its note', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.as(fam.kids.Maya)
    const { id: sub } = await submit(db, instanceId)
    await db.as(fam.parents.Pat)
    await db.q(`select decide_submission($1, false, 'Bed is still messy')`, [sub])
    expect(await status(db, instanceId)).toEqual({ status: 'open', claimed_by: null })
    expect(await db.one('select status, note from submissions where id=$1', [sub])).toEqual({ status: 'rejected', note: 'Bed is still messy' })
    expect(await balance(db, fam.kids.Maya)).toBe(0)
    // resubmit same day works
    await db.as(fam.kids.Maya)
    await submit(db, instanceId, 'f/k/p2.jpg')
    expect((await status(db, instanceId)).status).toBe('pending')
  })
})

test('shared chore: the second kid gets already_taken with the first kid\'s name', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db, { assignees: ['Maya', 'Leo'] })
    await db.as(fam.kids.Maya)
    await submit(db, instanceId)
    await db.as(fam.kids.Leo)
    expect(await db.err('select submit_chore($1, $2)', [instanceId, 'x.jpg'])).toMatch(/^already_taken:Maya$/)
    await db.as(fam.kids.Maya)
    expect(await db.err('select submit_chore($1, $2)', [instanceId, 'x.jpg'])).toMatch(/already_submitted/)
    await db.asAdmin()
    expect((await db.one('select count(*)::int n from submissions')).n).toBe(1)
  })
})

test('a kid who is not assigned cannot submit', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db, { assignees: ['Maya'] })
    await db.as(fam.kids.Leo)
    expect(await db.err('select submit_chore($1, $2)', [instanceId, 'x.jpg'])).toMatch(/not_assigned/)
  })
})

test('a past-day instance cannot be submitted', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.at('2026-12-01T20:00:00Z')
    await db.as(fam.kids.Maya)
    expect(await db.err('select submit_chore($1, $2)', [instanceId, 'x.jpg'])).toMatch(/not_today/)
  })
})

test('a once chore can be submitted any day in its window', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db, { repeat: 'once', starts_on: '2026-11-30', due_date: '2026-12-06' })
    await db.at('2026-12-03T20:00:00Z')
    await db.as(fam.kids.Maya)
    await submit(db, instanceId)
    expect((await status(db, instanceId)).status).toBe('pending')
  })
})

test('a submission needs a photo', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.as(fam.kids.Maya)
    expect(await db.err('select submit_chore($1, $2)', [instanceId, ''])).toMatch(/photo_required/)
  })
})

test('a kid cannot decide a submission, and a decided one cannot be decided again', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.as(fam.kids.Maya)
    const { id: sub } = await submit(db, instanceId)
    expect(await db.err('select decide_submission($1, true)', [sub])).toMatch(/parents_only/)
    await db.as(fam.parents.Pat)
    await db.q('select decide_submission($1, true)', [sub])
    expect(await db.err('select decide_submission($1, true)', [sub])).toMatch(/not_pending/)
    expect(await balance(db, fam.kids.Maya)).toBe(2)
  })
})

test('rejecting after the day is over marks it missed', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.as(fam.kids.Maya)
    const { id: sub } = await submit(db, instanceId)
    await db.at('2026-12-01T20:00:00Z')
    await db.as(fam.parents.Pat)
    await db.q(`select decide_submission($1, false, 'nope')`, [sub])
    expect((await status(db, instanceId)).status).toBe('missed')
  })
})

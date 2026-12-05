import { withTx, seedToday, balance } from './harness.js'

const inst = async (db, id) => {
  await db.asAdmin()
  return db.one('select status, claimed_by from chore_instances where id=$1', [id])
}
const logs = async (db) => {
  await db.asAdmin()
  return db.q('select actor, action, note from activity_log order by created_at')
}

test('mark done on a missed chore adds stars and is logged', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db, { stars: 3 })
    await db.at('2026-12-01T20:00:00Z')
    await db.asService()
    await db.q('select run_daily_jobs()')
    expect((await inst(db, instanceId)).status).toBe('missed')
    await db.as(fam.parents.Pat)
    await db.q(`select override_mark_done($1, null, 'phone was dead')`, [instanceId])
    expect(await inst(db, instanceId)).toEqual({ status: 'approved', claimed_by: fam.kids.Maya })
    expect(await balance(db, fam.kids.Maya)).toBe(3)
    expect(await logs(db)).toEqual([{ actor: fam.parents.Pat, action: 'mark_done', note: 'phone was dead' }])
  })
})

test('mark done on a pending chore approves the pending submission', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.as(fam.kids.Maya)
    const { id: sub } = await db.one(`select submit_chore($1, test_photo()) as id`, [instanceId])
    await db.as(fam.parents.Pat)
    await db.q('select override_mark_done($1)', [instanceId])
    await db.asAdmin()
    expect((await db.one('select status from submissions where id=$1', [sub])).status).toBe('approved')
    expect(await balance(db, fam.kids.Maya)).toBe(2)
  })
})

test('mark done on a shared chore requires choosing a kid', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db, { assignees: ['Maya', 'Leo'] })
    await db.as(fam.parents.Pat)
    expect(await db.err('select override_mark_done($1)', [instanceId])).toMatch(/kid_required/)
    await db.q('select override_mark_done($1, $2)', [instanceId, fam.kids.Leo])
    expect(await balance(db, fam.kids.Leo)).toBe(2)
  })
})

test('mark done rejects a kid who is not assigned', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db, { assignees: ['Maya'] })
    await db.as(fam.parents.Pat)
    expect(await db.err('select override_mark_done($1, $2)', [instanceId, fam.kids.Leo])).toMatch(/not_assigned/)
  })
})

test('excuse works from open and missed, not from pending', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.as(fam.parents.Pat)
    await db.q(`select override_excuse($1, 'sick')`, [instanceId])
    expect((await inst(db, instanceId)).status).toBe('excused')
    expect((await logs(db)).map((l) => l.action)).toEqual(['excuse'])
  })
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.as(fam.kids.Maya)
    await db.q(`select submit_chore($1, test_photo())`, [instanceId])
    await db.as(fam.parents.Pat)
    expect(await db.err('select override_excuse($1)', [instanceId])).toMatch(/invalid_status/)
  })
})

test('undo takes the stars back and may go negative', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db, { stars: 3 })
    await db.as(fam.parents.Pat)
    await db.q('select override_mark_done($1)', [instanceId])
    await db.asAdmin()
    await db.q(`insert into star_ledger(family_id, kid_id, delta, reason, note) values ($1,$2,-1,'adjustment','spent')`, [fam.familyId, fam.kids.Maya])
    expect(await balance(db, fam.kids.Maya)).toBe(2)
    await db.as(fam.parents.Pat)
    await db.q(`select override_undo($1, 'oops')`, [instanceId])
    expect(await balance(db, fam.kids.Maya)).toBe(-1)
    expect(await inst(db, instanceId)).toEqual({ status: 'open', claimed_by: null })
    expect((await logs(db)).map((l) => l.action)).toEqual(['mark_done', 'undo'])
  })
})

test('undo on a past day leaves the chore missed', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.as(fam.parents.Pat)
    await db.q('select override_mark_done($1)', [instanceId])
    await db.at('2026-12-02T20:00:00Z')
    await db.q('select override_undo($1)', [instanceId])
    expect((await inst(db, instanceId)).status).toBe('missed')
  })
})

test('undo only works on approved chores, and kids cannot override', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.as(fam.parents.Pat)
    expect(await db.err('select override_undo($1)', [instanceId])).toMatch(/invalid_status/)
    await db.as(fam.kids.Maya)
    expect(await db.err('select override_mark_done($1)', [instanceId])).toMatch(/parents_only/)
    expect(await db.err('select override_excuse($1)', [instanceId])).toMatch(/parents_only/)
  })
})

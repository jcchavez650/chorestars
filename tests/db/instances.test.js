import { withTx, seedFamily, seedChore } from './harness.js'

const instances = (db, choreId) =>
  db.q('select day::text, window_start::text, status, stars, recurring from chore_instances where chore_id=$1 order by day', [choreId])

test('daily chore gets one instance per day, idempotently', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    const c = await seedChore(db, fam, { repeat: 'daily', stars: 2 })
    await db.as(fam.kids.Maya)
    await db.q(`select ensure_instances($1, '2026-11-30')`, [fam.familyId])
    await db.q(`select ensure_instances($1, '2026-11-30')`, [fam.familyId])
    await db.asAdmin()
    expect(await instances(db, c)).toEqual([
      { day: '2026-11-30', window_start: '2026-11-30', status: 'open', stars: 2, recurring: true },
    ])
  })
})

test('weekly Tue/Thu chore only on those days', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    const c = await seedChore(db, fam, { repeat: 'weekly', weekdays: [2, 4] })
    await db.as(fam.parents.Pat)
    for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) await db.q(`select ensure_instances($1, $2)`, [fam.familyId, d])
    await db.asAdmin()
    expect((await instances(db, c)).map((r) => r.day)).toEqual(['2026-12-01', '2026-12-03'])
  })
})

test('chores do not occur before starts_on or when inactive', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    const c1 = await seedChore(db, fam, { starts_on: '2026-12-05' })
    const c2 = await seedChore(db, fam, { title: 'Old' })
    await db.q('update chores set active=false where id=$1', [c2])
    await db.as(fam.parents.Pat)
    await db.q(`select ensure_instances($1, '2026-12-01')`, [fam.familyId])
    await db.asAdmin()
    expect(await instances(db, c1)).toEqual([])
    expect(await instances(db, c2)).toEqual([])
  })
})

test('once chore has one instance spanning starts_on..due_date', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    const c = await seedChore(db, fam, { repeat: 'once', starts_on: '2026-11-30', due_date: '2026-12-06', stars: 5 })
    await db.as(fam.kids.Maya)
    await db.q(`select ensure_instances($1, '2026-11-30')`, [fam.familyId])
    await db.q(`select ensure_instances($1, '2026-12-02')`, [fam.familyId])
    await db.asAdmin()
    expect(await instances(db, c)).toEqual([
      { day: '2026-12-06', window_start: '2026-11-30', status: 'open', stars: 5, recurring: false },
    ])
  })
})

test('a member of another family cannot ensure instances for this one', async () => {
  await withTx(async (db) => {
    const a = await seedFamily(db, { name: 'A' })
    const b = await seedFamily(db, { name: 'B', parents: ['Bo'], kids: ['Zed'] })
    await db.as(b.parents.Bo)
    expect(await db.err(`select ensure_instances($1, '2026-11-30')`, [a.familyId])).toMatch(/not_your_family/)
  })
})

test('open instances from yesterday become missed; pending ones do not', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    const c1 = await seedChore(db, fam, { title: 'Bed' })
    const c2 = await seedChore(db, fam, { title: 'Teeth' })
    await db.at('2026-11-30T20:00:00Z')
    await db.asService()
    await db.q('select run_daily_jobs()')
    await db.asAdmin()
    await db.q(`update chore_instances set status='pending', claimed_by=$2 where chore_id=$1`, [c2, fam.kids.Maya])
    await db.at('2026-12-01T20:00:00Z')
    await db.asService()
    await db.q('select run_daily_jobs()')
    await db.asAdmin()
    const byDay = (rows) => Object.fromEntries(rows.map((r) => [r.day, r.status]))
    expect(byDay(await instances(db, c1))).toMatchObject({ '2026-11-30': 'missed', '2026-12-01': 'open' })
    expect(byDay(await instances(db, c2))).toMatchObject({ '2026-11-30': 'pending' })
  })
})

test('late evening in Los Angeles is still local today', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db, { timezone: 'America/Los_Angeles' })
    const c = await seedChore(db, fam)
    await db.at('2026-12-01T07:30:00Z') // 11:30pm Nov 30 in LA
    await db.asService()
    await db.q('select run_daily_jobs()')
    await db.asAdmin()
    expect(await db.one('select family_today($1)::text as d', [fam.familyId])).toEqual({ d: '2026-11-30' })
    expect((await instances(db, c)).find((r) => r.day === '2026-11-30').status).toBe('open')
    await db.at('2026-12-01T08:30:00Z') // 12:30am Dec 1 in LA
    await db.asService()
    await db.q('select run_daily_jobs()')
    await db.asAdmin()
    expect((await instances(db, c)).find((r) => r.day === '2026-11-30').status).toBe('missed')
  })
})

test('editing chore stars does not change existing instances; deactivate keeps past instances', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    const c = await seedChore(db, fam, { stars: 2 })
    await db.at('2026-12-01T20:00:00Z')
    await db.as(fam.parents.Pat)
    await db.q(`select ensure_instances($1, '2026-11-30')`, [fam.familyId])
    await db.q(`select ensure_instances($1, '2026-12-01')`, [fam.familyId])
    await db.q('update chores set stars=5 where id=$1', [c])
    await db.asAdmin()
    expect((await instances(db, c)).map((r) => r.stars)).toEqual([2, 2])
    await db.as(fam.parents.Pat)
    await db.q('select deactivate_chore($1)', [c])
    await db.asAdmin()
    expect((await instances(db, c)).map((r) => r.day)).toEqual(['2026-11-30'])
    expect((await db.one('select active from chores where id=$1', [c])).active).toBe(false)
    await db.as(fam.kids.Maya)
    expect(await db.err('select deactivate_chore($1)', [c])).toMatch(/parents_only/)
  })
})

test('moving a one-time chore\'s due date replaces its open instance instead of adding a second', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    const c = await seedChore(db, fam, { repeat: 'once', starts_on: '2026-11-30', due_date: '2026-12-03' })
    await db.at('2026-11-30T20:00:00Z')
    await db.as(fam.parents.Pat)
    await db.q(`select ensure_instances($1, '2026-11-30')`, [fam.familyId])
    await db.q(`update chores set due_date='2026-12-05' where id=$1`, [c])
    await db.q(`select ensure_instances($1, '2026-11-30')`, [fam.familyId])
    await db.asAdmin()
    expect((await instances(db, c)).map((r) => [r.day, r.status])).toEqual([['2026-12-05', 'open']])
  })
})

test('a one-time chore that is already done cannot have its date moved', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    const c = await seedChore(db, fam, { repeat: 'once', starts_on: '2026-11-30', due_date: '2026-12-03' })
    await db.at('2026-11-30T20:00:00Z')
    await db.as(fam.parents.Pat)
    await db.q(`select ensure_instances($1, '2026-11-30')`, [fam.familyId])
    await db.asAdmin()
    await db.q(`update chore_instances set status='approved', claimed_by=$2 where chore_id=$1`, [c, fam.kids.Maya])
    await db.as(fam.parents.Pat)
    expect(await db.err(`update chores set due_date='2026-12-05' where id=$1`, [c])).toMatch(/already_done/)
  })
})

test('changing a weekly chore\'s days removes today\'s open instance if today is no longer a chore day', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    const c = await seedChore(db, fam, { repeat: 'weekly', weekdays: [1] }) // Mondays
    await db.at('2026-11-30T20:00:00Z') // Monday
    await db.as(fam.parents.Pat)
    await db.q(`select ensure_instances($1, '2026-11-30')`, [fam.familyId])
    await db.q(`update chores set weekdays='{2}' where id=$1`, [c])
    await db.asAdmin()
    expect(await instances(db, c)).toEqual([])
  })
})

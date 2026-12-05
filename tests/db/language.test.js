import { withTx, seedFamily, seedToday } from './harness.js'

test('everyone starts in English and can switch only their own language', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    await db.as(fam.kids.Maya)
    expect(await db.one('select language from members where user_id = $1', [fam.kids.Maya])).toEqual({ language: 'en' })
    await db.q(`select set_my_language('es')`)
    expect(await db.one('select language from members where user_id = $1', [fam.kids.Maya])).toEqual({ language: 'es' })
    expect(await db.one('select language from members where user_id = $1', [fam.kids.Leo])).toEqual({ language: 'en' })
    expect(await db.err(`select set_my_language('fr')`)).toMatch(/invalid_language/)
    expect(await db.err(`update members set language = 'es' where user_id = $1`, [fam.kids.Leo])).toMatch(/permission denied/)
  })
})

test('notifications are written in each recipient\'s language', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db, { stars: 2 })
    await db.asAdmin()
    await db.q(`update members set language = 'es' where user_id = $1`, [fam.parents.Pat])
    await db.as(fam.kids.Maya)
    const { id: sub } = await db.one(`select submit_chore($1, test_photo()) as id`, [instanceId])
    await db.asService()
    expect(await db.q(`select title, body from notification_targets('submission_pending', $1)`, [sub])).toEqual([
      { title: 'Maya envió una foto', body: 'Make bed' },
    ])
    await db.asAdmin()
    await db.q(`update members set language = 'es' where user_id = $1`, [fam.kids.Maya])
    await db.as(fam.parents.Pat)
    await db.q(`select decide_submission($1, false, 'almohadas')`, [sub])
    await db.asService()
    expect(await db.q(`select title, body from notification_targets('submission_decided', $1)`, [sub])).toEqual([
      { title: 'Devuelta: Make bed', body: 'almohadas' },
    ])
  })
})

test('redemption notifications in Spanish', async () => {
  await withTx(async (db) => {
    const { fam } = await seedToday(db)
    await db.asAdmin()
    await db.q(`update members set language = 'es'`)
    await db.q(`insert into star_ledger(family_id, kid_id, delta, reason, note) values ($1,$2,50,'adjustment','x')`, [fam.familyId, fam.kids.Maya])
    await db.as(fam.kids.Maya)
    const { id } = await db.one(`select request_redemption('cash', null, 20) as id`)
    await db.asService()
    expect(await db.q(`select title from notification_targets('redemption_pending', $1)`, [id])).toEqual([{ title: 'Maya quiere: Cobrar $2.00' }])
    await db.as(fam.parents.Pat)
    await db.q('select decide_redemption($1, true)', [id])
    await db.asService()
    expect(await db.q(`select title from notification_targets('redemption_decided', $1)`, [id])).toEqual([{ title: '¡Sí! Cobrar $2.00' }])
  })
})

test('chore instances keep the Spanish name, and Spanish notifications use it', async () => {
  await withTx(async (db) => {
    const { fam, choreId } = await seedToday(db, { stars: 2 })
    await db.asAdmin()
    await db.q(`update chores set title_es = 'Tender la cama' where id = $1`, [choreId])
    await db.q(`delete from chore_instances where chore_id = $1`, [choreId])
    await db.asService()
    await db.q('select run_daily_jobs()')
    await db.asAdmin()
    const inst = await db.one(`select id, title, title_es from chore_instances where chore_id = $1 and day = '2026-11-30'`, [choreId])
    expect(inst).toMatchObject({ title: 'Make bed', title_es: 'Tender la cama' })
    await db.q(`update members set language = 'es' where user_id = $1`, [fam.parents.Pat])
    await db.as(fam.kids.Maya)
    const { id: sub } = await db.one(`select submit_chore($1, test_photo()) as id`, [inst.id])
    await db.asService()
    expect(await db.q(`select body from notification_targets('submission_pending', $1)`, [sub])).toEqual([{ body: 'Tender la cama' }])
  })
})

test('reward requests keep the Spanish name for Spanish notifications', async () => {
  await withTx(async (db) => {
    const { fam } = await seedToday(db)
    await db.asAdmin()
    await db.q(`update members set language = 'es' where user_id = $1`, [fam.parents.Pat])
    await db.q(`insert into star_ledger(family_id, kid_id, delta, reason, note) values ($1,$2,50,'adjustment','x')`, [fam.familyId, fam.kids.Maya])
    const { id: rw } = await db.one(`insert into rewards(family_id, title, title_es, stars) values ($1, 'Ice cream', 'Helado', 5) returning id`, [fam.familyId])
    await db.as(fam.kids.Maya)
    const { id } = await db.one(`select request_redemption('reward', $1) as id`, [rw])
    await db.asAdmin()
    expect(await db.one('select title, title_es from redemptions where id = $1', [id])).toEqual({ title: 'Ice cream', title_es: 'Helado' })
    await db.asService()
    expect(await db.q(`select title from notification_targets('redemption_pending', $1)`, [id])).toEqual([{ title: 'Maya quiere: Helado' }])
  })
})

test('a parent can set Spanish names on chores and rewards', async () => {
  await withTx(async (db) => {
    const { fam, choreId } = await seedToday(db)
    await db.as(fam.parents.Pat)
    await db.q(`update chores set title_es = 'Tender la cama' where id = $1`, [choreId])
    await db.q(`insert into rewards(family_id, title, title_es, stars) values ($1, 'Ice cream', 'Helado', 5)`, [fam.familyId])
    await db.asAdmin()
    expect((await db.one('select title_es from chores where id = $1', [choreId])).title_es).toBe('Tender la cama')
  })
})

test("adding a Spanish name updates today's not-yet-done chore, not finished ones", async () => {
  await withTx(async (db) => {
    const { fam, choreId, instanceId } = await seedToday(db)
    await db.asAdmin()
    const { id: doneId } = await db.one(`update chore_instances set status = 'approved', claimed_by = $2
      where chore_id = $1 and day = '2026-11-29' returning id`, [choreId, fam.kids.Maya])
    await db.as(fam.parents.Pat)
    await db.q(`update chores set title_es = 'Tender la cama' where id = $1`, [choreId])
    await db.asAdmin()
    expect((await db.one('select title_es from chore_instances where id = $1', [instanceId])).title_es).toBe('Tender la cama')
    expect((await db.one('select title_es from chore_instances where id = $1', [doneId])).title_es).toBeNull()
  })
})

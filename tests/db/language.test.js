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
    const { id: sub } = await db.one(`select submit_chore($1, 'p.jpg') as id`, [instanceId])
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

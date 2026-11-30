import { withTx, seedFamily, balance } from './harness.js'

async function famWithStars(db, stars) {
  const fam = await seedFamily(db)
  await db.asAdmin()
  await db.q(`insert into star_ledger(family_id, kid_id, delta, reason, note) values ($1,$2,$3,'adjustment','seed')`, [fam.familyId, fam.kids.Maya, stars])
  const { id: rewardId } = await db.one(`insert into rewards(family_id, title, emoji, stars) values ($1,'Screen time','📱',6) returning id`, [fam.familyId])
  return { fam, rewardId }
}
const owed = async (db, kid) => {
  await db.as(kid)
  return (await db.one('select cents from money_owed where kid_id=$1', [kid])).cents
}

test('a second request beyond available stars is refused', async () => {
  await withTx(async (db) => {
    const { fam, rewardId } = await famWithStars(db, 10)
    await db.as(fam.kids.Maya)
    await db.q(`select request_redemption('reward', $1)`, [rewardId])
    expect((await db.one('select available_stars($1) as a', [fam.kids.Maya])).a).toBe(4)
    expect(await db.err(`select request_redemption('reward', $1)`, [rewardId])).toMatch(/not_enough_stars/)
  })
})

test('declining releases the hold; approving deducts the stars', async () => {
  await withTx(async (db) => {
    const { fam, rewardId } = await famWithStars(db, 10)
    await db.as(fam.kids.Maya)
    const { id: r1 } = await db.one(`select request_redemption('reward', $1) as id`, [rewardId])
    await db.as(fam.parents.Pat)
    await db.q('select decide_redemption($1, false)', [r1])
    expect(await balance(db, fam.kids.Maya)).toBe(10)
    await db.as(fam.kids.Maya)
    const { id: r2 } = await db.one(`select request_redemption('reward', $1) as id`, [rewardId])
    await db.as(fam.parents.Pat)
    await db.q('select decide_redemption($1, true)', [r2])
    expect(await balance(db, fam.kids.Maya)).toBe(4)
    await db.as(fam.parents.Pat)
    expect(await db.err('select decide_redemption($1, true)', [r2])).toMatch(/not_pending/)
  })
})

test('cash out 20 stars at the default rate owes $2.00, and mark_paid settles it', async () => {
  await withTx(async (db) => {
    const { fam } = await famWithStars(db, 25)
    await db.as(fam.kids.Maya)
    const { id } = await db.one(`select request_redemption('cash', null, 20) as id`)
    await db.asAdmin()
    expect(await db.one('select cents, title from redemptions where id=$1', [id])).toEqual({ cents: 200, title: 'Cash out' })
    await db.as(fam.parents.Pat)
    await db.q('select decide_redemption($1, true)', [id])
    expect(await owed(db, fam.kids.Maya)).toBe(200)
    await db.as(fam.parents.Pat)
    expect((await db.one('select mark_paid($1) as c', [fam.kids.Maya])).c).toBe(200)
    expect(await owed(db, fam.kids.Maya)).toBe(0)
    await db.as(fam.parents.Pat)
    expect(await db.err('select mark_paid($1)', [fam.kids.Maya])).toMatch(/nothing_owed/)
  })
})

test('cash out needs a positive star amount and inactive rewards cannot be requested', async () => {
  await withTx(async (db) => {
    const { fam, rewardId } = await famWithStars(db, 25)
    await db.asAdmin()
    await db.q('update rewards set active=false where id=$1', [rewardId])
    await db.as(fam.kids.Maya)
    expect(await db.err(`select request_redemption('cash', null, 0)`)).toMatch(/invalid_amount/)
    expect(await db.err(`select request_redemption('reward', $1)`, [rewardId])).toMatch(/not_found/)
  })
})

test('parents cannot request redemptions; kids cannot decide or pay', async () => {
  await withTx(async (db) => {
    const { fam, rewardId } = await famWithStars(db, 25)
    await db.as(fam.parents.Pat)
    expect(await db.err(`select request_redemption('reward', $1)`, [rewardId])).toMatch(/kids_only/)
    await db.as(fam.kids.Maya)
    const { id } = await db.one(`select request_redemption('reward', $1) as id`, [rewardId])
    expect(await db.err('select decide_redemption($1, true)', [id])).toMatch(/parents_only/)
    expect(await db.err('select mark_paid($1)', [fam.kids.Maya])).toMatch(/parents_only/)
    expect(await db.err(`select adjust_stars($1, 5, 'x')`, [fam.kids.Maya])).toMatch(/parents_only/)
  })
})

test('adjust_stars requires a note', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    await db.as(fam.parents.Pat)
    expect(await db.err(`select adjust_stars($1, 5, '  ')`, [fam.kids.Maya])).toMatch(/note_required/)
    await db.q(`select adjust_stars($1, 5, 'helped grandma')`, [fam.kids.Maya])
    expect(await balance(db, fam.kids.Maya)).toBe(5)
  })
})

test('a parent cannot pay or adjust a kid from another family', async () => {
  await withTx(async (db) => {
    const a = await seedFamily(db, { name: 'A' })
    const b = await seedFamily(db, { name: 'B', parents: ['Bo'], kids: ['Zed'] })
    await db.as(a.parents.Pat)
    expect(await db.err(`select adjust_stars($1, 5, 'x')`, [b.kids.Zed])).toMatch(/not_found/)
  })
})

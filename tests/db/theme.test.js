import { withTx, seedFamily } from './harness.js'

const THEMES = ['classic', 'niners', 'chivas', 'ironman', 'spiderman', 'thor']

test('everyone starts on the niners theme and can switch only their own', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    await db.as(fam.kids.Maya)
    expect(await db.one('select theme from members where user_id = $1', [fam.kids.Maya])).toEqual({ theme: 'niners' })
    for (const t of THEMES) await db.q('select set_my_theme($1)', [t])
    expect(await db.one('select theme from members where user_id = $1', [fam.kids.Maya])).toEqual({ theme: 'thor' })
    expect(await db.one('select theme from members where user_id = $1', [fam.kids.Leo])).toEqual({ theme: 'niners' })
    expect(await db.err(`select set_my_theme('batman')`)).toMatch(/invalid_theme/)
    expect(await db.err(`update members set theme = 'thor' where user_id = $1`, [fam.kids.Leo])).toMatch(/permission denied/)
  })
})

test("a parent can set the kitchen screen's theme, but not a kid's, and not another family's", async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    const other = await seedFamily(db, { name: 'B', parents: ['Bo'], kids: ['Zed'] })
    await db.asAdmin()
    const { id: kitchen } = await db.one(`insert into auth.users(email) values ('kitchen@test.invalid') returning id`)
    await db.q(`insert into members(user_id, family_id, role, display_name) values ($1, $2, 'kitchen', 'Kitchen')`, [kitchen, fam.familyId])
    await db.as(fam.parents.Pat)
    await db.q(`select set_kitchen_theme($1, 'spiderman')`, [kitchen])
    expect(await db.one('select theme from members where user_id = $1', [kitchen])).toEqual({ theme: 'spiderman' })
    expect(await db.err(`select set_kitchen_theme($1, 'thor')`, [fam.kids.Maya])).toMatch(/not_found/)
    await db.as(other.parents.Bo)
    expect(await db.err(`select set_kitchen_theme($1, 'thor')`, [kitchen])).toMatch(/not_found/)
    await db.as(fam.kids.Maya)
    expect(await db.err(`select set_kitchen_theme($1, 'thor')`, [kitchen])).toMatch(/parents_only/)
  })
})

test("kitchen_status includes the kitchen screen's theme", async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db, { kitchen: true })
    await db.as(fam.parents.Pat)
    await db.q(`select set_kitchen_theme($1, 'thor')`, [fam.kitchen])
    expect(await db.q('select user_id, theme from kitchen_status()')).toEqual([{ user_id: fam.kitchen, theme: 'thor' }])
  })
})

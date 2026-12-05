import { withTx, seedFamily, seedToday } from './harness.js'

test('a kid cannot submit a chore with a photo that does not exist', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.as(fam.kids.Maya)
    const fake = `${fam.familyId}/${fam.kids.Maya}/never-uploaded.jpg`
    expect(await db.err('select submit_chore($1, $2)', [instanceId, fake])).toMatch(/invalid_photo/)
  })
})

test("a kid cannot submit a chore using a sibling's photo", async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db, { assignees: ['Maya'] })
    await db.as(fam.kids.Leo)
    const { p } = await db.one('select test_photo() as p')
    await db.as(fam.kids.Maya)
    expect(await db.err('select submit_chore($1, $2)', [instanceId, p])).toMatch(/invalid_photo/)
  })
})

test('a kid can only create chore lists for today or yesterday', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    await db.at('2026-11-30T20:00:00Z')
    await db.as(fam.kids.Maya)
    expect(await db.err(`select ensure_instances($1, '2026-11-01')`, [fam.familyId])).toMatch(/invalid_date/)
    expect(await db.err(`select ensure_instances($1, '2027-01-01')`, [fam.familyId])).toMatch(/invalid_date/)
    expect(await db.err(`select ensure_instances($1, '2026-11-30')`, [fam.familyId])).toBeNull()
    expect(await db.err(`select ensure_instances($1, '2026-11-29')`, [fam.familyId])).toBeNull()
  })
})

test('the photo bucket only accepts images up to 5 MB', async () => {
  await withTx(async (db) => {
    const b = await db.one(`select file_size_limit, allowed_mime_types from storage.buckets where id = 'proofs'`)
    expect(b).toEqual({ file_size_limit: '5242880', allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'] })
  })
})

test('signed-in users have no truncate rights on anything', async () => {
  await withTx(async (db) => {
    const rows = await db.q(`select distinct table_name from information_schema.role_table_grants
      where grantee = 'authenticated' and table_schema = 'public' and privilege_type = 'TRUNCATE'`)
    expect(rows).toEqual([])
  })
})

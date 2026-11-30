import { withTx, seedFamily, seedToday } from './harness.js'

const put = (db, name) => db.err(`insert into storage.objects(bucket_id, name, owner) values ('proofs', $1, auth.uid())`, [name])

test('a kid can upload only into their own family/kid folder', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    await db.as(fam.kids.Maya)
    expect(await put(db, `${fam.familyId}/${fam.kids.Maya}/a.jpg`)).toBeNull()
    expect(await put(db, `${fam.familyId}/${fam.kids.Leo}/a.jpg`)).toMatch(/row-level security/)
    expect(await put(db, `00000000-0000-0000-0000-000000000000/${fam.kids.Maya}/a.jpg`)).toMatch(/row-level security/)
  })
})

test('siblings cannot see each other\'s photos; parents can; other families cannot', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    const other = await seedFamily(db, { name: 'B', parents: ['Bo'], kids: ['Zed'] })
    await db.as(fam.kids.Maya)
    await put(db, `${fam.familyId}/${fam.kids.Maya}/a.jpg`)
    const count = async () => (await db.one(`select count(*)::int n from storage.objects where bucket_id='proofs'`)).n
    await db.as(fam.kids.Leo)
    expect(await count()).toBe(0)
    await db.as(fam.parents.Pat)
    expect(await count()).toBe(1)
    await db.as(fam.kids.Maya)
    expect(await count()).toBe(1)
    await db.as(other.parents.Bo)
    expect(await count()).toBe(0)
  })
})

test('photos_to_purge returns photos decided more than 30 days ago', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.as(fam.kids.Maya)
    const { id: sub } = await db.one(`select submit_chore($1, 'f/k/a.jpg') as id`, [instanceId])
    await db.as(fam.parents.Pat)
    await db.q('select decide_submission($1, true)', [sub])
    await db.asService()
    await db.at('2026-12-29T20:00:00Z') // 29 days later
    expect(await db.q('select * from photos_to_purge()')).toEqual([])
    await db.at('2026-12-31T20:00:00Z') // 31 days later
    expect(await db.q('select * from photos_to_purge()')).toEqual([{ submission_id: sub, photo_path: 'f/k/a.jpg' }])
    await db.q('select mark_photos_purged($1)', [[sub]])
    expect(await db.q('select * from photos_to_purge()')).toEqual([])
    await db.as(fam.parents.Pat)
    expect(await db.err('select * from photos_to_purge()')).toMatch(/permission denied/)
  })
})

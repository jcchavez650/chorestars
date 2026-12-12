import { test, expect } from 'vitest'
import { withTx, seedFamily } from './harness.js'

const count = async (db, sql = 'select count(*) from family_photos', params = []) => Number((await db.one(sql, params)).count)

async function seed(db) {
  const fam = await seedFamily(db, { kitchen: true })
  await db.asAdmin()
  const { id } = await db.one(`insert into auth.users(email) values ('sam@test.invalid') returning id`)
  await db.q(`insert into members(user_id, family_id, role, display_name, language) values ($1,$2,'parent','Sam','es')`, [id, fam.familyId])
  fam.parents.Sam = id
  return fam
}
/** Kid uploads and shares; returns the photo id. */
async function share(db, fam, kid = 'Maya') {
  await db.as(fam.kids[kid])
  return (await db.one('select share_photo(test_family_photo()) as id')).id
}
async function parentAdds(db, fam) {
  await db.as(fam.parents.Pat)
  return (await db.one('select add_photo(test_family_photo()) as id')).id
}

test("a kid's shared photo is pending and invisible to the kitchen until approved", async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const id = await share(db, fam)
    expect(await db.one('select status from family_photos where id = $1', [id])).toEqual({ status: 'pending' })
    await db.as(fam.kitchen)
    expect(await count(db)).toBe(0)
    await db.as(fam.parents.Pat)
    await db.q('select decide_photo($1, true)', [id])
    expect(await db.one('select status, decided_by from family_photos where id = $1', [id])).toEqual({ status: 'approved', decided_by: fam.parents.Pat })
    await db.as(fam.kitchen)
    expect(await count(db)).toBe(1)
  })
})

test("a parent's photo is approved immediately", async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const id = await parentAdds(db, fam)
    expect(await db.one('select status, uploaded_by from family_photos where id = $1', [id])).toEqual({ status: 'approved', uploaded_by: fam.parents.Pat })
    await db.as(fam.kitchen)
    expect(await count(db)).toBe(1)
  })
})

test("kids cannot see a sibling's photos", async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    await share(db, fam, 'Maya')
    await db.as(fam.kids.Leo)
    expect(await count(db)).toBe(0)
    await db.as(fam.kids.Maya)
    expect(await count(db)).toBe(1)
    await db.as(fam.parents.Sam)
    expect(await count(db)).toBe(1)
  })
})

test('kids cannot approve photos, and parents cannot call kid or kitchen paths', async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const id = await share(db, fam)
    expect(await db.err('select decide_photo($1, true)', [id])).toMatch(/parents_only/)
    expect(await db.err('select set_photo_hidden($1, true)', [id])).toMatch(/parents_only/)
    expect(await db.err('select add_photo(test_family_photo())')).toMatch(/parents_only/)
    await db.as(fam.parents.Pat)
    expect(await db.err('select share_photo(test_family_photo())')).toMatch(/kids_only/)
    await db.as(fam.kitchen)
    expect(await db.err('select decide_photo($1, true)', [id])).toMatch(/parents_only/)
    expect(await db.err('select share_photo($1)', ['x'])).toMatch(/kids_only/)
    expect(await db.err('select add_photo($1)', ['x'])).toMatch(/parents_only/)
    expect(await db.err('select delete_photo($1)', [id])).toMatch(/not_found/)
  })
})

test('no direct writes to family_photos', async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const id = await parentAdds(db, fam)
    for (const who of [fam.parents.Pat, fam.kids.Maya, fam.kitchen]) {
      await db.as(who)
      expect(await db.err(`insert into family_photos(family_id, uploaded_by, photo_path, status) values ($1,$2,'a','approved')`, [fam.familyId, who])).toMatch(/permission denied/)
      expect(await db.err(`update family_photos set hidden = true where id = $1`, [id])).toMatch(/permission denied/)
      expect(await db.err('delete from family_photos where id = $1', [id])).toMatch(/permission denied/)
    }
  })
})

test("share_photo rejects a path outside the kid's folder or one that was never uploaded", async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    await db.as(fam.kids.Maya)
    expect(await db.err('select share_photo($1)', [`${fam.familyId}/${fam.kids.Leo}/a.jpg`])).toMatch(/invalid_photo/)
    expect(await db.err('select share_photo($1)', [`${fam.familyId}/${fam.kids.Maya}/missing.jpg`])).toMatch(/invalid_photo/)
    // A file that exists in the proofs bucket is not a family photo.
    await db.q(`insert into storage.objects(bucket_id, name, owner) values ('proofs', $1, auth.uid())`, [`${fam.familyId}/${fam.kids.Maya}/p.jpg`])
    expect(await db.err('select share_photo($1)', [`${fam.familyId}/${fam.kids.Maya}/p.jpg`])).toMatch(/invalid_photo/)
    expect(await db.err(`select share_photo('')`)).toMatch(/invalid_photo/)
    await db.as(fam.parents.Pat)
    expect(await db.err('select add_photo($1)', [`${fam.familyId}/${fam.parents.Sam}/a.jpg`])).toMatch(/invalid_photo/)
    expect(await db.err('select add_photo($1)', [`${fam.familyId}/${fam.parents.Pat}/missing.jpg`])).toMatch(/invalid_photo/)
  })
})

test('the same file cannot be shared twice', async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    await db.as(fam.kids.Maya)
    const { p } = await db.one('select test_family_photo() as p')
    await db.q('select share_photo($1)', [p])
    expect(await db.err('select share_photo($1)', [p])).toMatch(/invalid_photo/)
  })
})

test('hidden photo disappears for the kitchen', async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const id = await parentAdds(db, fam)
    await db.q('select set_photo_hidden($1, true)', [id])
    await db.as(fam.kitchen)
    expect(await count(db)).toBe(0)
    await db.as(fam.parents.Pat)
    expect(await count(db)).toBe(1)
    await db.q('select set_photo_hidden($1, false)', [id])
    await db.as(fam.kitchen)
    expect(await count(db)).toBe(1)
  })
})

test("a kid can delete only their own pending photo; a parent can delete any", async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const mine = await share(db, fam, 'Maya')
    const { photo_path } = await db.one('select photo_path from family_photos where id = $1', [mine])
    await db.as(fam.kids.Leo)
    expect(await db.err('select delete_photo($1)', [mine])).toMatch(/not_found/)
    await db.as(fam.kids.Maya)
    expect((await db.one('select delete_photo($1) as p', [mine])).p).toBe(photo_path)
    expect(await count(db)).toBe(0)
    // Once approved, a kid can no longer delete it.
    const second = await share(db, fam, 'Maya')
    await db.as(fam.parents.Pat)
    await db.q('select decide_photo($1, true)', [second])
    await db.as(fam.kids.Maya)
    expect(await db.err('select delete_photo($1)', [second])).toMatch(/not_found/)
    await db.as(fam.parents.Pat)
    expect(await db.one('select delete_photo($1) as p', [second])).toMatchObject({ p: expect.stringContaining(fam.kids.Maya) })
    expect(await count(db)).toBe(0)
  })
})

test('decide_photo only works on pending photos in your family', async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const other = await seedFamily(db, { name: 'B', parents: ['Bo'], kids: ['Zed'] })
    const id = await share(db, fam)
    await db.as(other.parents.Bo)
    expect(await db.err('select decide_photo($1, true)', [id])).toMatch(/not_found/)
    expect(await db.err('select delete_photo($1)', [id])).toMatch(/not_found/)
    await db.as(fam.parents.Pat)
    await db.q('select decide_photo($1, false)', [id])
    expect(await db.err('select decide_photo($1, true)', [id])).toMatch(/not_pending/)
  })
})

const storageCount = async (db) => Number((await db.one(`select count(*) from storage.objects where bucket_id = 'family-photos'`)).count)

test('the kitchen can read only approved, non-hidden photo files', async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const pending = await share(db, fam, 'Maya')
    const approved = await parentAdds(db, fam)
    const hidden = await parentAdds(db, fam)
    await db.q('select set_photo_hidden($1, true)', [hidden])
    await db.as(fam.kitchen)
    const names = (await db.q(`select name from storage.objects where bucket_id = 'family-photos'`)).map((r) => r.name)
    await db.asAdmin()
    const { photo_path } = await db.one('select photo_path from family_photos where id = $1', [approved])
    expect(names).toEqual([photo_path])
    expect(pending).toBeTruthy()
    // The kitchen cannot upload.
    await db.as(fam.kitchen)
    expect(await db.err(`insert into storage.objects(bucket_id, name, owner) values ('family-photos', $1, auth.uid())`, [`${fam.familyId}/${fam.kitchen}/a.jpg`])).toMatch(/row-level security/)
  })
})

test('storage: parents and kids upload to their own folder; kids see only their own files; parents see the family', async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const other = await seedFamily(db, { name: 'B', parents: ['Bo'], kids: ['Zed'] })
    const put = (name) => db.err(`insert into storage.objects(bucket_id, name, owner) values ('family-photos', $1, auth.uid())`, [name])
    await db.as(fam.kids.Maya)
    expect(await put(`${fam.familyId}/${fam.kids.Maya}/a.jpg`)).toBeNull()
    expect(await put(`${fam.familyId}/${fam.kids.Leo}/a.jpg`)).toMatch(/row-level security/)
    await db.as(fam.parents.Pat)
    expect(await put(`${fam.familyId}/${fam.parents.Pat}/a.jpg`)).toBeNull()
    expect(await put(`${fam.familyId}/${fam.parents.Sam}/a.jpg`)).toMatch(/row-level security/)
    expect(await storageCount(db)).toBe(2)
    await db.as(fam.kids.Leo)
    expect(await storageCount(db)).toBe(0)
    await db.as(fam.kids.Maya)
    expect(await storageCount(db)).toBe(1)
    await db.as(other.parents.Bo)
    expect(await storageCount(db)).toBe(0)
  })
})

test('family-photos bucket is private with the same limits as proofs', async () => {
  await withTx(async (db) => {
    await db.asAdmin()
    const b = await db.one(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'family-photos'`)
    expect(b).toEqual({ public: false, file_size_limit: '5242880', allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'] })
  })
})

test('declined photos older than 7 days are listed for purge', async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const old = await share(db, fam, 'Maya')
    const recent = await share(db, fam, 'Leo')
    const kept = await share(db, fam, 'Maya')
    await db.as(fam.parents.Pat)
    await db.at('2026-11-20T12:00:00Z')
    await db.q('select decide_photo($1, false)', [old])
    await db.at('2026-11-28T12:00:00Z')
    await db.q('select decide_photo($1, false)', [recent])
    await db.q('select decide_photo($1, true)', [kept])
    await db.asAdmin()
    const { photo_path } = await db.one('select photo_path from family_photos where id = $1', [old])
    await db.asService()
    await db.at('2026-11-30T12:00:00Z')
    expect(await db.q('select * from declined_photos_to_purge()')).toEqual([{ id: old, photo_path }])
    await db.q('select delete_family_photo_rows($1)', [[old]])
    expect(await db.q('select * from declined_photos_to_purge()')).toEqual([])
    await db.at('2026-12-06T12:00:00Z')
    expect((await db.q('select id from declined_photos_to_purge()')).map((r) => r.id)).toEqual([recent])
    await db.as(fam.parents.Pat)
    expect(await db.err('select * from declined_photos_to_purge()')).toMatch(/permission denied/)
    expect(await db.err('select delete_family_photo_rows($1)', [[recent]])).toMatch(/permission denied/)
  })
})

test('orphan_family_photos finds family-photo uploads older than a day with no row', async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const base = `${fam.familyId}/${fam.kids.Maya}`
    await db.asAdmin()
    await db.q(`insert into storage.objects(bucket_id, name, created_at) values
      ('family-photos', $1, '2026-11-28T00:00:00Z'), ('family-photos', $2, '2026-11-28T00:00:00Z'),
      ('family-photos', $3, '2026-11-30T19:00:00Z'), ('proofs', $4, '2026-11-28T00:00:00Z')`,
      [`${base}/used.jpg`, `${base}/orphan-old.jpg`, `${base}/orphan-new.jpg`, `${base}/proof.jpg`])
    await db.as(fam.kids.Maya)
    await db.q('select share_photo($1)', [`${base}/used.jpg`])
    await db.asService()
    await db.at('2026-11-30T20:00:00Z')
    expect(await db.q('select name from orphan_family_photos()')).toEqual([{ name: `${base}/orphan-old.jpg` }])
    await db.as(fam.parents.Pat)
    expect(await db.err('select * from orphan_family_photos()')).toMatch(/permission denied/)
  })
})

test('push_event maps family_photos changes', async () => {
  await withTx(async (db) => {
    await db.asAdmin()
    const ev = async (op, o, n) => (await db.one('select push_event($1,$2,$3,$4) as e', ['family_photos', op, o, n])).e
    expect(await ev('INSERT', null, 'pending')).toBe('photo_pending')
    expect(await ev('INSERT', null, 'approved')).toBeNull()
    expect(await ev('UPDATE', 'pending', 'approved')).toBe('photo_decided')
    expect(await ev('UPDATE', 'pending', 'declined')).toBe('photo_decided')
    expect(await ev('UPDATE', 'approved', 'approved')).toBeNull()
    expect(await ev('UPDATE', 'pending', 'pending')).toBeNull()
    // Existing tables are unchanged.
    expect((await db.one(`select push_event('submissions','INSERT',null,'pending') as e`)).e).toBe('submission_pending')
    expect((await db.one(`select push_event('redemptions','UPDATE','pending','approved') as e`)).e).toBe('redemption_decided')
    expect((await db.one(`select push_event('other','INSERT',null,'pending') as e`)).e).toBeNull()
  })
})

test('notification_targets for photo_pending targets every parent in their language', async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const id = await share(db, fam)
    await db.asService()
    const rows = await db.q(`select user_id, title, body, url from notification_targets('photo_pending', $1)`, [id])
    expect(rows.find((r) => r.user_id === fam.parents.Pat)).toEqual({ user_id: fam.parents.Pat, title: 'Maya shared a photo', body: '', url: '#/parent' })
    expect(rows.find((r) => r.user_id === fam.parents.Sam)).toEqual({ user_id: fam.parents.Sam, title: 'Maya compartió una foto', body: '', url: '#/parent' })
    expect(rows).toHaveLength(2)
  })
})

test('notification_targets for photo_decided tells the kid in their language', async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    await db.asAdmin()
    await db.q(`update members set language = 'es' where user_id = $1`, [fam.kids.Leo])
    const a = await share(db, fam, 'Maya')
    const b = await share(db, fam, 'Leo')
    const c = await share(db, fam, 'Maya')
    await db.as(fam.parents.Pat)
    await db.q('select decide_photo($1, true)', [a])
    await db.q('select decide_photo($1, false)', [b])
    await db.asService()
    const t = async (id) => db.q(`select user_id, title, body, url from notification_targets('photo_decided', $1)`, [id])
    expect(await t(a)).toEqual([{ user_id: fam.kids.Maya, title: 'Photo approved', body: '', url: '#/kid/photos' }])
    expect(await t(b)).toEqual([{ user_id: fam.kids.Leo, title: 'Foto no aprobada', body: '', url: '#/kid/photos' }])
    expect(await t(c)).toEqual([]) // still pending
    expect(await db.q(`select * from notification_targets('photo_pending', $1)`, [a])).toEqual([]) // already decided
  })
})

test('after delete_photo the file can be removed from storage, and only then', async () => {
  await withTx(async (db) => {
    const fam = await seed(db)
    const kidPhoto = await share(db, fam, 'Maya')
    const leoPhoto = await share(db, fam, 'Leo')
    const parentPhoto = await parentAdds(db, fam)
    await db.asAdmin()
    const path = async (id) => (await db.one('select photo_path from family_photos where id = $1', [id])).photo_path
    const [kp, lp, pp] = [await path(kidPhoto), await path(leoPhoto), await path(parentPhoto)]
    const del = async (name) => (await db.q(`delete from storage.objects where bucket_id = 'family-photos' and name = $1 returning 1`, [name])).length
    // While a row references the file, nobody can delete it.
    for (const who of [fam.parents.Pat, fam.kids.Maya, fam.kitchen]) {
      await db.as(who)
      expect(await del(kp)).toBe(0)
    }
    // A kid deletes their own pending photo, then the file.
    await db.as(fam.kids.Maya)
    await db.q('select delete_photo($1)', [kidPhoto])
    await db.as(fam.kids.Leo)
    expect(await del(kp)).toBe(0) // sibling cannot
    await db.as(fam.kitchen)
    expect(await del(kp)).toBe(0)
    await db.as(fam.kids.Maya)
    expect(await del(kp)).toBe(1)
    expect(await storageCount(db)).toBe(0)
    // A kid cannot delete a sibling's file even when its row is gone.
    await db.as(fam.parents.Pat)
    await db.q('select delete_photo($1)', [leoPhoto])
    await db.as(fam.kids.Maya)
    expect(await del(lp)).toBe(0)
    // A parent removes any family file once its row is gone; the kitchen never can.
    await db.as(fam.parents.Pat)
    await db.q('select delete_photo($1)', [parentPhoto])
    await db.as(fam.kitchen)
    expect(await del(pp)).toBe(0)
    await db.as(fam.parents.Pat)
    expect(await del(pp)).toBe(1)
    expect(await del(lp)).toBe(1)
    expect(await storageCount(db)).toBe(0)
  })
})

import { withTx, seedFamily } from './harness.js'

async function newUser(db, email) {
  await db.asAdmin()
  return (await db.one('insert into auth.users(email) values ($1) returning id', [email])).id
}

test('create_family with a valid code makes the caller a parent and uses up the code', async () => {
  await withTx(async (db) => {
    const u = await newUser(db, 'jc@test.invalid')
    await db.q(`insert into family_creation_codes(code) values ('HELLO1')`)
    await db.as(u)
    const { create_family: fid } = await db.one(`select create_family('HELLO1', 'Chavez', 'JC', 'America/Chicago')`)
    const me = await db.one('select role, display_name, family_id from members where user_id = $1', [u])
    expect(me).toEqual({ role: 'parent', display_name: 'JC', family_id: fid })
    expect((await db.one('select timezone from families')).timezone).toBe('America/Chicago')
    await db.asAdmin()
    expect((await db.one(`select used_by from family_creation_codes where code='HELLO1'`)).used_by).toBe(u)
  })
})

test('a used or unknown family code is rejected with invalid_code', async () => {
  await withTx(async (db) => {
    const u1 = await newUser(db, 'a@test.invalid')
    const u2 = await newUser(db, 'b@test.invalid')
    await db.q(`insert into family_creation_codes(code) values ('ONCE')`)
    await db.as(u1)
    await db.q(`select create_family('ONCE', 'F1', 'A', 'America/Los_Angeles')`)
    await db.as(u2)
    expect(await db.err(`select create_family('ONCE', 'F2', 'B', 'America/Los_Angeles')`)).toMatch(/invalid_code/)
    expect(await db.err(`select create_family('NOPE', 'F2', 'B', 'America/Los_Angeles')`)).toMatch(/invalid_code/)
  })
})

test('someone already in a family cannot create another', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    await db.q(`insert into family_creation_codes(code) values ('X1')`)
    await db.as(fam.parents.Pat)
    expect(await db.err(`select create_family('X1', 'F2', 'Pat', 'America/Los_Angeles')`)).toMatch(/already_in_family/)
  })
})

test('a kid cannot create an invite', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    await db.as(fam.kids.Maya)
    expect(await db.err(`select create_invite()`)).toMatch(/parents_only/)
  })
})

test('accept_invite joins the family as a parent', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    await db.as(fam.parents.Pat)
    const { create_invite: code } = await db.one(`select create_invite()`)
    expect(code).toMatch(/^[A-Z2-9]{8}$/)
    const u = await newUser(db, 'sam@test.invalid')
    await db.as(u)
    const { accept_invite: fid } = await db.one(`select accept_invite($1, 'Sam')`, [code])
    expect(fid).toBe(fam.familyId)
    expect((await db.one('select role from members where user_id=$1', [u])).role).toBe('parent')
    const u2 = await newUser(db, 'x@test.invalid')
    await db.as(u2)
    expect(await db.err(`select accept_invite($1, 'X')`, [code])).toMatch(/invalid_invite/)
  })
})

test('an expired invite is rejected', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    await db.at('2026-11-01T00:00:00Z')
    await db.as(fam.parents.Pat)
    const { create_invite: code } = await db.one(`select create_invite()`)
    await db.at('2026-11-09T00:00:00Z')
    const u = await newUser(db, 'late@test.invalid')
    await db.as(u)
    expect(await db.err(`select accept_invite($1, 'Late')`, [code])).toMatch(/invalid_invite/)
  })
})

test('add_kid_member is only callable by the service role', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    const k = await newUser(db, 'newkid@kids.chorestars.invalid')
    await db.as(fam.parents.Pat)
    expect(await db.err(`select add_kid_member($1, $2, 'Ana', 'ana')`, [k, fam.familyId])).toMatch(/permission denied/)
    await db.asService()
    await db.q(`select add_kid_member($1, $2, 'Ana', 'ana')`, [k, fam.familyId])
    await db.asAdmin()
    expect(await db.one('select role, username from members where user_id=$1', [k])).toEqual({ role: 'kid', username: 'ana' })
  })
})

test('a parent can set the weather location; a kid and the kitchen cannot', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db, { kitchen: true })
    const set = `update families set weather_place = 'Stockton, California', weather_lat = 37.9577, weather_lon = -121.2908 where id = $1 returning 1`
    await db.as(fam.parents.Pat)
    expect(await db.q(set, [fam.familyId])).toHaveLength(1)
    expect(await db.one('select weather_place, weather_lat, weather_lon from families')).toEqual({
      weather_place: 'Stockton, California', weather_lat: 37.9577, weather_lon: -121.2908,
    })
    for (const who of [fam.kids.Maya, fam.kitchen]) {
      await db.as(who)
      const e = await db.err(set, [fam.familyId])
      expect(e || (await db.q(set, [fam.familyId])).length).toBeFalsy()
    }
    await db.asAdmin()
    expect((await db.one('select weather_place from families where id = $1', [fam.familyId])).weather_place).toBe('Stockton, California')
  })
})

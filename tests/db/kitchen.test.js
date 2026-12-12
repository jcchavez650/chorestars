import { test, expect } from 'vitest'
import { withTx, seedFamily, seedChore, seedToday } from './harness.js'

/** Family with a kitchen account, chores for Maya and Leo, instances generated for 2026-11-30. */
async function seedKitchen(db) {
  const fam = await seedFamily(db, { kitchen: true })
  await seedChore(db, fam, { title: 'Make bed', assignees: ['Maya'] })
  await seedChore(db, fam, { title: 'Feed dog', assignees: ['Leo'] })
  await db.at('2026-11-30T20:00:00Z')
  await db.asService()
  await db.q('select run_daily_jobs()')
  await db.asAdmin()
  return fam
}

/** A write is blocked if it errors or RLS filters it to zero rows. */
async function blocked(db, sql, params = []) {
  const e = await db.err(sql + ' returning 1', params)
  if (e) return true
  return (await db.q(sql + ' returning 1', params)).length === 0
}
const ownCount = async (db, familyId) => {
  await db.asAdmin()
  const n = Number((await db.one('select count(*) from chore_instances where family_id = $1', [familyId])).count)
  return n
}
const count = async (db, table) => Number((await db.one(`select count(*) from ${table}`)).count)

test("kitchen sees every kid's chore instances for its family", async () => {
  await withTx(async (db) => {
    const fam = await seedKitchen(db)
    const expected = Number((await db.one('select count(*) from chore_instances where family_id = $1', [fam.familyId])).count)
    expect(expected).toBeGreaterThanOrEqual(2)
    await db.as(fam.kitchen)
    expect(await count(db, 'chore_instances')).toBe(expected)
    expect((await db.q('select distinct title from chore_instances order by title')).map((r) => r.title)).toEqual(['Feed dog', 'Make bed'])
    expect(await count(db, 'chore_assignees')).toBe(2)
    expect(await count(db, 'members')).toBe(4) // Pat, Maya, Leo, Kitchen
  })
})

test('kitchen cannot see another family’s data', async () => {
  await withTx(async (db) => {
    const fam = await seedKitchen(db)
    const other = await seedKitchen(db)
    const own = await ownCount(db, fam.familyId)
    await db.as(fam.kitchen)
    expect(await count(db, 'chore_instances')).toBe(own)
    expect((await db.one('select count(*) from chore_instances where family_id = $1', [other.familyId])).count).toBe('0')
    expect((await db.one('select count(*) from chore_assignees a join chore_instances i using (chore_id) where i.family_id = $1', [other.familyId])).count).toBe('0')
    expect((await db.one('select count(*) from members where family_id = $1', [other.familyId])).count).toBe('0')
    expect((await db.one('select count(*) from families where id = $1', [other.familyId])).count).toBe('0')
    expect((await db.one('select count(*) from families')).count).toBe('1')
  })
})

test('kitchen cannot read money or proof data', async () => {
  await withTx(async (db) => {
    const { fam, instanceId } = await seedToday(db)
    await db.asAdmin()
    const { id: kitchen } = await db.one(`insert into auth.users(email) values ('k@kitchen.invalid') returning id`)
    await db.q(`insert into members(user_id, family_id, role, display_name) values ($1, $2, 'kitchen', 'Kitchen')`, [kitchen, fam.familyId])
    await db.q(`insert into submissions(instance_id, family_id, kid_id, status) values ($1, $2, $3, 'approved')`, [instanceId, fam.familyId, fam.kids.Maya])
    await db.q(`update chore_instances set status='approved' where id=$1`, [instanceId])
    await db.q(`insert into star_ledger(family_id, kid_id, delta, reason) values ($1, $2, 2, 'chore')`, [fam.familyId, fam.kids.Maya])
    expect(await count(db, 'star_ledger')).toBe(1) // data exists; kitchen must still see none
    expect(await count(db, 'submissions')).toBe(1)
    await db.as(kitchen)
    for (const t of ['star_ledger', 'submissions', 'redemptions', 'payouts', 'activity_log', 'invites']) {
      expect(await count(db, t), t).toBe(0)
    }
  })
})

test('kitchen cannot write', async () => {
  await withTx(async (db) => {
    const fam = await seedKitchen(db)
    await db.as(fam.kitchen)
    const k = fam.kitchen
    expect(await blocked(db, `update chore_instances set status='approved'`)).toBe(true)
    expect((await db.one(`select count(*) from chore_instances where status='approved'`)).count).toBe('0')
    expect(await db.err(`insert into chores(family_id, title, stars, repeat, starts_on) values ($1, 'x', 1, 'daily', '2026-11-30')`, [fam.familyId])).not.toBeNull()
    expect(await blocked(db, `update families set name='x'`)).toBe(true)
    expect(await blocked(db, `update members set role='parent' where user_id=$1`, [k])).toBe(true)
    expect(await blocked(db, `update members set display_name='x' where user_id=$1`, [k])).toBe(true)
    expect(await db.err(`insert into push_subscriptions(user_id, endpoint, p256dh, auth) values ($1, 'https://push/k', 'k', 'a')`, [k])).not.toBeNull()
    await db.asAdmin()
    expect((await db.one('select role from members where user_id=$1', [k])).role).toBe('kitchen')
    expect((await db.one('select name from families where id=$1', [fam.familyId])).name).toBe('Test family')
  })
})

test('kitchen cannot call parent or kid RPCs', async () => {
  await withTx(async (db) => {
    const fam = await seedKitchen(db)
    await db.asAdmin()
    const inst = (await db.one('select id from chore_instances limit 1')).id
    await db.as(fam.kitchen)
    expect(await db.err('select decide_submission($1, true)', [inst])).toMatch(/parents_only/)
    expect(await db.err('select override_mark_done($1)', [inst])).toMatch(/parents_only/)
    expect(await db.err('select adjust_stars($1, 1, $2)', [fam.kids.Maya, 'x'])).toMatch(/parents_only/)
    expect(await db.err('select submit_chore($1, $2)', [inst, null])).not.toBeNull()
    expect(await db.err('select create_invite()')).toMatch(/parents_only/)
    expect(await db.err(`select set_my_language('es')`)).toBeNull()
    await db.asAdmin()
    expect((await db.one('select language from members where user_id=$1', [fam.kitchen])).language).toBe('es')
  })
})

test('only parents can see kitchen status', async () => {
  await withTx(async (db) => {
    const fam = await seedKitchen(db)
    await db.as(fam.parents.Pat)
    const rows = await db.q('select * from kitchen_status()')
    expect(rows).toHaveLength(1)
    expect(rows[0].user_id).toBe(fam.kitchen)
    await db.as(fam.kids.Maya)
    expect(await db.err('select * from kitchen_status()')).toMatch(/parents_only/)
    await db.as(fam.kitchen)
    expect(await db.err('select * from kitchen_status()')).toMatch(/parents_only/)
  })
})

test('add_kitchen_member is service-role only and stores language', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db)
    await db.asAdmin()
    const { id } = await db.one(`insert into auth.users(email) values ('kk@kitchen.invalid') returning id`)
    await db.as(fam.parents.Pat)
    expect(await db.err('select add_kitchen_member($1, $2)', [id, fam.familyId])).not.toBeNull()
    await db.asService()
    await db.q(`select add_kitchen_member($1, $2, 'es')`, [id, fam.familyId])
    await db.asAdmin()
    const m = await db.one('select role, display_name, language from members where user_id=$1', [id])
    expect(m).toEqual({ role: 'kitchen', display_name: 'Kitchen', language: 'es' })
  })
})

test('kitchen can run the app join: instances with their chore and assignee counts', async () => {
  await withTx(async (db) => {
    const fam = await seedFamily(db, { kitchen: true })
    await seedChore(db, fam, { title: 'Shared', assignees: ['Maya', 'Leo'] })
    await seedChore(db, fam, { title: 'Solo', assignees: ['Maya'] })
    await db.at('2026-11-30T20:00:00Z')
    await db.asService()
    await db.q('select run_daily_jobs()')
    await db.as(fam.kitchen)
    const rows = await db.q(`select i.title, c.id as chore, c.time_of_day,
        (select count(*) from chore_assignees a where a.chore_id = c.id)::int as n
      from chore_instances i left join chores c on c.id = i.chore_id`)
    expect(rows.length).toBeGreaterThanOrEqual(2)
    expect(rows.every((r) => r.chore !== null)).toBe(true)
    expect(new Set(rows.filter((r) => r.title === 'Shared').map((r) => r.n))).toEqual(new Set([2]))
    expect(new Set(rows.filter((r) => r.title === 'Solo').map((r) => r.n))).toEqual(new Set([1]))
  })
})

test('kitchen may call ensure_instances (idempotent, own family, today/yesterday only)', async () => {
  await withTx(async (db) => {
    const fam = await seedKitchen(db)
    const other = await seedKitchen(db)
    const otherBefore = await ownCount(db, other.familyId)
    const before = await ownCount(db, fam.familyId)
    await db.as(fam.kitchen)
    // Allowed, and a repeat creates nothing new.
    expect(await db.err('select ensure_instances($1, $2)', [fam.familyId, '2026-11-30'])).toBeNull()
    expect(await db.err('select ensure_instances($1, $2)', [fam.familyId, '2026-11-30'])).toBeNull()
    expect(await db.err('select ensure_instances($1, $2)', [fam.familyId, '2026-11-29'])).toBeNull()
    // Not another family, not other dates.
    expect(await db.err('select ensure_instances($1, $2)', [other.familyId, '2026-11-30'])).toMatch(/not_your_family/)
    expect(await db.err('select ensure_instances($1, $2)', [fam.familyId, '2026-12-25'])).toMatch(/invalid_date/)
    expect(await db.err('select ensure_instances($1, $2)', [fam.familyId, '2026-10-01'])).toMatch(/invalid_date/)
    expect(await ownCount(db, other.familyId)).toBe(otherBefore)
    await db.as(fam.kitchen)
    const days = (await db.q('select distinct day::text from chore_instances order by 1')).map((r) => r.day)
    expect(days.every((d) => d >= '2026-11-29' && d <= '2026-11-30')).toBe(true)
    expect(await ownCount(db, fam.familyId)).toBeGreaterThanOrEqual(before)
  })
})

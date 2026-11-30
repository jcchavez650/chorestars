import { withTx, seedFamily, seedChore } from './harness.js'

async function seedInstanceAndSubmission(db, fam, kid) {
  const choreId = await seedChore(db, fam, { assignees: [kid] })
  const inst = await db.one(
    `insert into chore_instances(chore_id, family_id, day, window_start, status, claimed_by, stars, title, emoji, recurring)
     values ($1,$2,'2026-11-30','2026-11-30','pending',$3,2,'Make bed','🛏',true) returning id`,
    [choreId, fam.familyId, fam.kids[kid]],
  )
  await db.q(
    `insert into submissions(instance_id, family_id, kid_id, photo_path, status) values ($1,$2,$3,'p.jpg','pending')`,
    [inst.id, fam.familyId, fam.kids[kid]],
  )
  return { choreId, instanceId: inst.id }
}

test("a kid cannot read a sibling's submissions or another family's chores", async () => {
  await withTx(async (db) => {
    const a = await seedFamily(db, { name: 'A' })
    const b = await seedFamily(db, { name: 'B', parents: ['Bo'], kids: ['Zed'] })
    await seedInstanceAndSubmission(db, a, 'Leo')
    await seedChore(db, b, { assignees: ['Zed'] })
    await db.as(a.kids.Maya)
    expect(await db.q('select * from submissions')).toHaveLength(0)
    expect(await db.q('select * from chore_instances')).toHaveLength(0)
    expect(await db.q('select * from chores where family_id = $1', [b.familyId])).toHaveLength(0)
    await db.as(a.kids.Leo)
    expect(await db.q('select * from submissions')).toHaveLength(1)
  })
})

test('a kid cannot insert into star_ledger or update chore_instances directly', async () => {
  await withTx(async (db) => {
    const a = await seedFamily(db)
    const { instanceId } = await seedInstanceAndSubmission(db, a, 'Maya')
    await db.as(a.kids.Maya)
    const e1 = await db.err(
      `insert into star_ledger(family_id, kid_id, delta, reason) values ($1,$2,100,'adjustment')`,
      [a.familyId, a.kids.Maya],
    )
    expect(e1).toMatch(/row-level security|permission denied/)
    const e2 = await db.err(`update chore_instances set status='approved' where id=$1`, [instanceId])
    expect(e2).toMatch(/permission denied/)
    const e3 = await db.err(`update members set role='parent' where user_id=$1`, [a.kids.Maya])
    expect(e3).toMatch(/permission denied/)
    const e4 = await db.err(`insert into chores(family_id, title, stars, repeat, starts_on) values ($1,'x',99,'daily','2026-11-30')`, [a.familyId])
    expect(e4).toMatch(/row-level security|permission denied/)
  })
})

test('a parent sees all kids in their family but none from another family', async () => {
  await withTx(async (db) => {
    const a = await seedFamily(db, { name: 'A' })
    const b = await seedFamily(db, { name: 'B', parents: ['Bo'], kids: ['Zed'] })
    await seedInstanceAndSubmission(db, a, 'Maya')
    await seedInstanceAndSubmission(db, a, 'Leo')
    await seedInstanceAndSubmission(db, b, 'Zed')
    await db.as(a.parents.Pat)
    const kids = await db.q(`select display_name from members where role='kid' order by 1`)
    expect(kids.map((k) => k.display_name)).toEqual(['Leo', 'Maya'])
    expect(await db.q('select * from submissions')).toHaveLength(2)
    expect(await db.q('select * from families')).toHaveLength(1)
  })
})

test('kid_balances equals the sum of ledger deltas', async () => {
  await withTx(async (db) => {
    const a = await seedFamily(db)
    for (const d of [3, 2, -4]) {
      await db.q(`insert into star_ledger(family_id, kid_id, delta, reason, note) values ($1,$2,$3,'adjustment','t')`, [a.familyId, a.kids.Maya, d])
    }
    await db.as(a.kids.Maya)
    const rows = await db.q('select kid_id, stars from kid_balances')
    expect(rows).toEqual([{ kid_id: a.kids.Maya, stars: 1 }])
    await db.as(a.parents.Pat)
    const all = await db.q('select kid_id, stars from kid_balances order by stars desc')
    expect(all).toHaveLength(2)
    expect(all[0].stars).toBe(1)
    expect(all[1].stars).toBe(0)
  })
})

test('every public table has RLS enabled', async () => {
  await withTx(async (db) => {
    const rows = await db.q(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    )
    expect(rows).toEqual([])
  })
})

test('no function in public is executable by anon or PUBLIC', async () => {
  await withTx(async (db) => {
    const rows = await db.q(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prokind = 'f'
         and (has_function_privilege('anon', p.oid, 'execute')
              or coalesce(p.proacl::text like '%{=X%' or p.proacl::text like '%,=X%', true))`,
    )
    expect(rows.map((r) => r.proname)).toEqual([])
  })
})

test("a kid cannot see a sibling's chores, assignments, or username", async () => {
  await withTx(async (db) => {
    const a = await seedFamily(db)
    await db.asAdmin()
    await db.q(`update members set username='leo_secret' where user_id=$1`, [a.kids.Leo])
    const leoOnly = await seedChore(db, a, { title: 'Leo only', assignees: ['Leo'] })
    const shared = await seedChore(db, a, { title: 'Shared', assignees: ['Maya', 'Leo'] })
    await db.as(a.kids.Maya)
    expect((await db.q('select id from chores')).map((r) => r.id)).toEqual([shared])
    expect(await db.q('select * from chore_assignees where chore_id=$1', [leoOnly])).toEqual([])
    expect(await db.q('select kid_id from chore_assignees where chore_id=$1', [shared])).toHaveLength(2)
    const members = await db.q('select * from list_members()')
    expect(members.find((m) => m.display_name === 'Leo').username).toBeNull()
    expect(await db.err('select username from members')).toMatch(/permission denied/)
    await db.as(a.parents.Pat)
    expect((await db.q('select * from list_members()')).find((m) => m.display_name === 'Leo').username).toBe('leo_secret')
  })
})

test('anonymous visitors have no privileges on any public table or view', async () => {
  await withTx(async (db) => {
    const rows = await db.q(`select distinct table_name from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'`)
    expect(rows).toEqual([])
  })
})

test('the service role (used by Edge Functions) can read and write every public table', async () => {
  await withTx(async (db) => {
    const rows = await db.q(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'
         and not (has_table_privilege('service_role', c.oid, 'select') and has_table_privilege('service_role', c.oid, 'insert')
                  and has_table_privilege('service_role', c.oid, 'update') and has_table_privilege('service_role', c.oid, 'delete'))`,
    )
    expect(rows.map((r) => r.relname)).toEqual([])
    const fam = await seedFamily(db)
    await db.asService()
    expect(await db.one('select role from members where user_id = $1', [fam.parents.Pat])).toEqual({ role: 'parent' })
  })
})

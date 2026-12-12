import pg from 'pg'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const migrationsDir = path.resolve(here, '../../supabase/migrations')
const adminUrl = process.env.TEST_DATABASE_URL || 'postgres://postgres@localhost:54329/postgres'
const TEST_DB = 'chore_test'
export const testUrl = adminUrl.replace(/\/[^/]*$/, `/${TEST_DB}`)

export async function applyMigrations() {
  const admin = new pg.Client(adminUrl)
  await admin.connect()
  await admin.query(`drop database if exists ${TEST_DB} with (force)`)
  await admin.query(`create database ${TEST_DB}`)
  await admin.end()
  const c = new pg.Client(testUrl)
  await c.connect()
  try {
    await c.query(fs.readFileSync(path.join(here, 'shim.sql'), 'utf8'))
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql') && !f.endsWith('_schedules.sql')).sort()
    for (const f of files) {
      try {
        await c.query(fs.readFileSync(path.join(migrationsDir, f), 'utf8'))
      } catch (e) {
        e.message = `${f}: ${e.message}`
        throw e
      }
    }
    // Test-only helpers (e.g. test_photo()) go in after the migrations lock functions down.
    await c.query(fs.readFileSync(path.join(here, 'test-helpers.sql'), 'utf8'))
  } finally {
    await c.end()
  }
}

function makeDb(client) {
  const db = {
    async q(sql, params = []) {
      return (await client.query(sql, params)).rows
    },
    async one(sql, params = []) {
      return (await client.query(sql, params)).rows[0]
    },
    /** Run sql expecting failure; returns the error message (or null if it succeeded). */
    async err(sql, params = []) {
      await client.query('savepoint t')
      try {
        await client.query(sql, params)
        await client.query('release savepoint t')
        return null
      } catch (e) {
        await client.query('rollback to savepoint t')
        return e.message
      }
    },
    async as(userId) {
      await client.query('reset role')
      await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId])
      await client.query('set local role authenticated')
    },
    async asService() {
      await client.query('reset role')
      await client.query(`select set_config('request.jwt.claim.sub', '', true)`)
      await client.query('set local role service_role')
    },
    async asAdmin() {
      await client.query('reset role')
      await client.query(`select set_config('request.jwt.claim.sub', '', true)`)
    },
    async at(iso) {
      await client.query(`select set_config('app.now', $1, true)`, [iso])
    },
  }
  return db
}

export async function withTx(fn) {
  const client = new pg.Client(testUrl)
  await client.connect()
  await client.query('begin')
  try {
    await fn(makeDb(client))
  } finally {
    await client.query('rollback').catch(() => {})
    await client.end()
  }
}

/** Seed a family as admin. Returns ids keyed by display name. */
export async function seedFamily(db, { name = 'Test family', parents = ['Pat'], kids = ['Maya', 'Leo'], timezone = 'America/Los_Angeles', kitchen = false } = {}) {
  await db.asAdmin()
  const { id: familyId } = await db.one('insert into families(name, timezone) values ($1, $2) returning id', [name, timezone])
  const out = { familyId, parents: {}, kids: {} }
  for (const [role, list, bucket] of [['parent', parents, 'parents'], ['kid', kids, 'kids']]) {
    for (const n of list) {
      const { id } = await db.one('insert into auth.users(email) values ($1) returning id', [`${n.toLowerCase()}-${familyId.slice(0, 8)}@test.invalid`])
      await db.q('insert into members(user_id, family_id, role, display_name) values ($1, $2, $3, $4)', [id, familyId, role, n])
      out[bucket][n] = id
    }
  }
  if (kitchen) {
    const { id } = await db.one('insert into auth.users(email) values ($1) returning id', [`kitchen-${familyId}@kitchen.chorestars.invalid`])
    await db.q(`insert into members(user_id, family_id, role, display_name) values ($1, $2, 'kitchen', 'Kitchen')`, [id, familyId])
    out.kitchen = id
  }
  return out
}

/** Create a chore with assignees as admin; returns chore id. */
export async function seedChore(db, fam, { title = 'Make bed', emoji = '🛏', stars = 2, repeat = 'daily', weekdays = null, due_date = null, starts_on = '2026-11-01', assignees = ['Maya'] } = {}) {
  await db.asAdmin()
  const { id } = await db.one(
    `insert into chores(family_id, title, emoji, stars, repeat, weekdays, due_date, starts_on)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [fam.familyId, title, emoji, stars, repeat, weekdays, due_date, starts_on],
  )
  for (const k of assignees) await db.q('insert into chore_assignees(chore_id, kid_id) values ($1, $2)', [id, fam.kids[k]])
  return id
}

/** Family + one chore + today's instance at 2026-11-30 noon LA. Returns { fam, choreId, instanceId }. */
export async function seedToday(db, choreOpts = {}) {
  const fam = await seedFamily(db)
  const choreId = await seedChore(db, fam, choreOpts)
  await db.at('2026-11-30T20:00:00Z')
  await db.asService()
  await db.q('select run_daily_jobs()')
  await db.asAdmin()
  const row = await db.one(
    `select id from chore_instances where chore_id=$1 and day = coalesce($2::date, '2026-11-30')`,
    [choreId, choreOpts.due_date ?? null],
  )
  return { fam, choreId, instanceId: row.id }
}

export async function balance(db, kidId) {
  await db.asAdmin()
  return (await db.one('select coalesce(sum(delta),0)::int as s from star_ledger where kid_id=$1', [kidId])).s
}

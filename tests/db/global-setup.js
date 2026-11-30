import { applyMigrations } from './harness.js'
export default async function setup() {
  await applyMigrations()
}

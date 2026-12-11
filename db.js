const { Pool } = require('pg')
const fs = require('node:fs')
const path = require('node:path')

const pool = new Pool({
  host: process.env.PGHOST || '127.0.0.1',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'postgres',
  database: process.env.PGDATABASE || 'paw_of_hope',
  connectionTimeoutMillis: 5000
})

async function transaction(task) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await task(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

async function init() {
  await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(8403167)')
    await client.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'))
  })
}

module.exports = { pool, init, transaction }

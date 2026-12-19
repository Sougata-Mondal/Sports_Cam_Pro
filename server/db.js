import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const LOCAL_STORE_PATH = path.join(DATA_DIR, 'store.json');

const EMPTY_STATE = {
  tournaments: [],
  activeTournamentId: '',
  activeMatch: null,
  visual: null
};

let pool = null;
let dbMode = 'local-file';
let dbConnected = false;
let dbError = null;

function shouldUseSsl(connectionString) {
  if (process.env.PGSSL === 'false') return false;
  if (process.env.PGSSL === 'true') return true;
  return !connectionString.includes('localhost') && !connectionString.includes('127.0.0.1');
}

export async function initDb() {
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (!databaseUrl) {
    dbMode = 'local-file';
    dbConnected = true;
    dbError = null;
    await fs.mkdir(DATA_DIR, { recursive: true });
    return getDbInfo();
  }

  try {
    pool = new Pool({
      connectionString: databaseUrl,
      ssl: shouldUseSsl(databaseUrl) ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000
    });

    await pool.query(`
      CREATE TABLE IF NOT EXISTS cricket_tournaments (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS cricket_app_state (
        key TEXT PRIMARY KEY,
        data JSONB,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    dbMode = 'postgres';
    dbConnected = true;
    dbError = null;
    console.log('Connected to PostgreSQL database (DATABASE_URL).');
  } catch (err) {
    dbMode = 'local-file';
    dbConnected = false;
    dbError = err instanceof Error ? err.message : String(err);
    console.warn('PostgreSQL connection failed, falling back to local file store:', dbError);
    pool = null;
    await fs.mkdir(DATA_DIR, { recursive: true });
  }

  return getDbInfo();
}

export function getDbInfo() {
  return {
    mode: dbMode,
    connected: dbConnected,
    error: dbError
  };
}

export async function loadState() {
  if (dbMode === 'postgres' && pool) {
    const [tourRes, stateRes] = await Promise.all([
      pool.query('SELECT id, data FROM cricket_tournaments ORDER BY updated_at DESC'),
      pool.query('SELECT key, data FROM cricket_app_state')
    ]);

    const tournaments = tourRes.rows.map((r) => r.data);
    const stateMap = new Map(stateRes.rows.map((r) => [r.key, r.data]));

    return {
      tournaments,
      activeTournamentId: stateMap.get('activeTournamentId') ?? '',
      activeMatch: stateMap.get('activeMatch') ?? null,
      visual: stateMap.get('visual') ?? null
    };
  }

  try {
    const raw = await fs.readFile(LOCAL_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      tournaments: Array.isArray(parsed.tournaments) ? parsed.tournaments : [],
      activeTournamentId: typeof parsed.activeTournamentId === 'string' ? parsed.activeTournamentId : '',
      activeMatch: parsed.activeMatch || null,
      visual: parsed.visual || null
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

export async function saveState(payload) {
  const clean = {
    tournaments: Array.isArray(payload?.tournaments) ? payload.tournaments : [],
    activeTournamentId: typeof payload?.activeTournamentId === 'string' ? payload.activeTournamentId : '',
    activeMatch: payload?.activeMatch || null,
    visual: payload?.visual || null
  };

  if (dbMode === 'postgres' && pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const ids = clean.tournaments.map((t) => String(t.id));
      if (ids.length === 0) {
        await client.query('DELETE FROM cricket_tournaments');
      } else {
        await client.query(
          'DELETE FROM cricket_tournaments WHERE NOT (id = ANY($1::text[]))',
          [ids]
        );
      }

      for (const tour of clean.tournaments) {
        await client.query(
          `
          INSERT INTO cricket_tournaments (id, data, updated_at)
          VALUES ($1, $2::jsonb, NOW())
          ON CONFLICT (id) DO UPDATE
          SET data = EXCLUDED.data, updated_at = NOW();
          `,
          [String(tour.id), JSON.stringify(tour)]
        );
      }

      const entries = [
        ['activeTournamentId', clean.activeTournamentId],
        ['activeMatch', clean.activeMatch],
        ['visual', clean.visual]
      ];
      for (const [key, val] of entries) {
        await client.query(
          `
          INSERT INTO cricket_app_state (key, data, updated_at)
          VALUES ($1, $2::jsonb, NOW())
          ON CONFLICT (key) DO UPDATE
          SET data = EXCLUDED.data, updated_at = NOW();
          `,
          [key, JSON.stringify(val)]
        );
      }

      await client.query('COMMIT');
      return clean;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(LOCAL_STORE_PATH, JSON.stringify(clean, null, 2), 'utf8');
  return clean;
}

import { Hono } from 'hono'
import { z } from 'zod'
import { readJson } from '../lib/parse'
import { requireUser } from '../middleware/guards'
import type { AppEnv } from '../types'

/**
 * Native sync. A device pushes the rows it changed since its last sync and
 * pulls everything that changed on the server since its cursor. Conflicts are
 * resolved per row with last-write-wins on the client timestamp, then the
 * device id as a deterministic tiebreak.
 *
 * The actual tables stay untouched by the protocol. Database triggers (see
 * migration 0018) maintain `sync_meta` and `sync_changes` for every write from
 * the web app or a device, including cascaded deletes, so web changes flow to
 * phones without touching the existing routes.
 */

type Row = Record<string, unknown>

interface Meta {
  entity_id: string
  updated_at: string
  device_id: string
  deleted: number
}

interface EntityConfig {
  entity: string
  table: string
  /** Writable columns, excluding `user_id` which the server always owns. */
  columns: string[]
  /** Primary key columns, in table order. */
  pk: string[]
  /** Builds the change-feed id from a full row. */
  entityId: (row: Row) => string
  /** Rebuilds the key columns from a change-feed id. */
  keyFromId: (id: string) => Row
}

const single = (): Pick<EntityConfig, 'entityId' | 'keyFromId'> => ({
  entityId: (row) => String(row.id),
  keyFromId: (id) => ({ id }),
})

const link = (left: string): Pick<EntityConfig, 'entityId' | 'keyFromId'> => ({
  entityId: (row) => `${String(row[left])}:${String(row.word_id)}`,
  keyFromId: (id) => {
    const split = id.indexOf(':')
    if (split < 0) return { [left]: id, word_id: '' }
    return { [left]: id.slice(0, split), word_id: id.slice(split + 1) }
  },
})

/**
 * Dependency order: parents before children when applying, children before
 * parents when wiping. The pull payload uses the same order.
 */
const ENTITIES: EntityConfig[] = [
  {
    entity: 'categories',
    table: 'categories',
    columns: ['id', 'name', 'color', 'sort_order', 'created_at', 'updated_at'],
    pk: ['id'],
    ...single(),
  },
  {
    entity: 'sections',
    table: 'sections',
    columns: ['id', 'category_id', 'name', 'sort_order', 'created_at', 'updated_at'],
    pk: ['id'],
    ...single(),
  },
  {
    entity: 'words',
    table: 'words',
    columns: [
      'id',
      'type',
      'lemma',
      'is_important',
      'known_status',
      'cefr_level',
      'notes',
      'details_json',
      'created_at',
      'updated_at',
    ],
    pk: ['id'],
    ...single(),
  },
  {
    entity: 'meanings',
    table: 'meanings',
    columns: [
      'id',
      'word_id',
      'is_main',
      'persian',
      'persian_note',
      'german_explanation',
      'preposition',
      'preposition_case',
      'similar_words_json',
      'sort_order',
      'created_at',
      'updated_at',
    ],
    pk: ['id'],
    ...single(),
  },
  {
    entity: 'examples',
    table: 'examples',
    columns: ['id', 'meaning_id', 'german', 'sort_order', 'created_at', 'updated_at'],
    pk: ['id'],
    ...single(),
  },
  {
    entity: 'section_words',
    table: 'section_words',
    columns: ['section_id', 'word_id', 'sort_order', 'created_at', 'updated_at'],
    pk: ['section_id', 'word_id'],
    ...link('section_id'),
  },
  {
    entity: 'category_words',
    table: 'category_words',
    columns: ['category_id', 'word_id', 'sort_order', 'created_at', 'updated_at'],
    pk: ['category_id', 'word_id'],
    ...link('category_id'),
  },
  {
    entity: 'video_groups',
    table: 'video_groups',
    columns: ['id', 'name', 'category_id', 'created_at', 'updated_at'],
    pk: ['id'],
    ...single(),
  },
  {
    entity: 'library_videos',
    table: 'library_videos',
    columns: [
      'id',
      'group_id',
      'kind',
      'video_id',
      'title',
      'thumbnail_url',
      'channel_id',
      'channel_title',
      'duration_text',
      'created_at',
      'updated_at',
    ],
    pk: ['id'],
    ...single(),
  },
  {
    entity: 'saved_playlists',
    table: 'saved_playlists',
    columns: [
      'id',
      'playlist_id',
      'title',
      'group_id',
      'thumbnail_url',
      'channel_id',
      'channel_title',
      'video_count_text',
      'created_at',
      'updated_at',
    ],
    pk: ['id'],
    ...single(),
  },
  {
    entity: 'followed_channels',
    table: 'followed_channels',
    columns: [
      'id',
      'channel_id',
      'title',
      'handle',
      'avatar_url',
      'banner_url',
      'description',
      'subscriber_text',
      'category',
      'created_at',
      'updated_at',
    ],
    pk: ['id'],
    ...single(),
  },
  {
    entity: 'watch_history',
    table: 'watch_history',
    columns: [
      'id',
      'video_id',
      'title',
      'channel_id',
      'channel_title',
      'thumbnail_url',
      'duration_text',
      'position_seconds',
      'duration_seconds',
      'watched_at',
      'created_at',
      'updated_at',
    ],
    pk: ['id'],
    ...single(),
  },
  {
    entity: 'saved_reading_texts',
    table: 'saved_reading_texts',
    columns: [
      'id',
      'title',
      'level',
      'topic',
      'reading_json',
      'section_id',
      'created_at',
      'updated_at',
    ],
    pk: ['id'],
    ...single(),
  },
]

const ENTITY_BY_NAME = new Map(ENTITIES.map((config) => [config.entity, config]))

const recordSchema = z.record(z.string(), z.unknown())
const syncRequestSchema = z.object({
  deviceId: z.string().min(1).max(80),
  since: z.number().int().min(0).default(0),
  /** Wipe the server library first; used when the user picks "replace server". */
  replace: z.boolean().optional(),
  /**
   * Identifies one replace run. The device sends it with every chunk, so the
   * wipe happens once and later chunks are still allowed to overwrite rows
   * that the wipe just tombstoned.
   */
  replaceId: z.string().min(1).max(80).optional(),
  push: z.record(z.string(), z.array(recordSchema)).default({}),
})

const CHANGES_PER_PULL = 500
const KEEP_CHANGES = 20_000
const IN_CHUNK = 50
const FTS_CHUNK = 50

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ')
}

function chunk<T>(values: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < values.length; i += size) out.push(values.slice(i, i + size))
  return out
}

/** `(timestamp, device)` lexicographic order; the device breaks exact ties. */
function wins(
  incomingAt: string,
  incomingDevice: string,
  serverAt: string | null,
  serverDevice: string | null,
): boolean {
  if (!serverAt) return true
  if (incomingAt > serverAt) return true
  if (incomingAt < serverAt) return false
  return incomingDevice > (serverDevice ?? '')
}

/** All metadata for one entity, in as few statements as D1 allows. */
async function readMetaMap(
  db: D1Database,
  userId: string,
  entity: string,
  ids: string[],
): Promise<Map<string, Meta>> {
  const map = new Map<string, Meta>()
  for (const chunkIds of chunk([...new Set(ids)], IN_CHUNK)) {
    const result = await db
      .prepare(
        `SELECT entity_id, updated_at, device_id, deleted FROM sync_meta
         WHERE user_id = ? AND entity = ? AND entity_id IN (${placeholders(chunkIds.length)})`,
      )
      .bind(userId, entity, ...chunkIds)
      .all<Meta>()
    for (const row of result.results) map.set(row.entity_id, row)
  }
  return map
}

async function readAllMeta(
  db: D1Database,
  userId: string,
): Promise<Map<string, Meta & { entity: string }>> {
  const result = await db
    .prepare(
      'SELECT entity, entity_id, updated_at, device_id, deleted FROM sync_meta WHERE user_id = ?',
    )
    .bind(userId)
    .all<Meta & { entity: string }>()
  const map = new Map<string, Meta & { entity: string }>()
  for (const row of result.results) map.set(`${row.entity}:${row.entity_id}`, row)
  return map
}

async function writeMeta(
  db: D1Database,
  userId: string,
  entity: string,
  entityId: string,
  updatedAt: string,
  deviceId: string,
  deleted: boolean,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO sync_meta (user_id, entity, entity_id, updated_at, device_id, deleted)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, entity, entity_id) DO UPDATE SET
         updated_at = excluded.updated_at,
         device_id = excluded.device_id,
         deleted = excluded.deleted`,
    )
    .bind(userId, entity, entityId, updatedAt, deviceId, deleted ? 1 : 0)
    .run()
}

/** Reads the live rows for a set of change-feed ids. */
async function readRows(
  db: D1Database,
  userId: string,
  config: EntityConfig,
  ids: string[],
): Promise<Map<string, Row>> {
  const map = new Map<string, Row>()
  for (const chunkIds of chunk([...new Set(ids)], IN_CHUNK)) {
    const where =
      config.pk.length === 1
        ? `${config.pk[0]} IN (${placeholders(chunkIds.length)})`
        : chunkIds.map(() => `(${config.pk.map((column) => `${column} = ?`).join(' AND ')})`).join(' OR ')
    const params =
      config.pk.length === 1
        ? chunkIds
        : chunkIds.flatMap((id) => config.pk.map((column) => config.keyFromId(id)[column]))
    const result = await db
      .prepare(
        `SELECT ${config.columns.join(', ')} FROM ${config.table}
         WHERE user_id = ? AND (${where})`,
      )
      .bind(userId, ...params)
      .all<Row>()
    for (const row of result.results) map.set(config.entityId(row), row)
  }
  return map
}

/**
 * Rebuilds the FTS rows for synced words. Mirrors `buildFtsText` without
 * hydrating the whole word graph.
 */
async function reindexWords(db: D1Database, userId: string, wordIds: string[]): Promise<void> {
  const unique = [...new Set(wordIds)]
  for (const ids of chunk(unique, FTS_CHUNK)) {
    const list = placeholders(ids.length)
    await db.batch([
      db.prepare(`DELETE FROM words_fts WHERE word_id IN (${list})`).bind(...ids),
      db
        .prepare(
          `INSERT INTO words_fts (word_id, lemma, persian, german, examples)
           SELECT w.id, w.lemma,
             COALESCE((
               SELECT group_concat(
                 m.persian || ' ' || COALESCE((
                   SELECT group_concat(json_extract(s.value, '$.differenceFa'), ' ')
                   FROM json_each(m.similar_words_json) s
                 ), ''),
                 ' '
               )
               FROM meanings m WHERE m.word_id = w.id
             ), ''),
             COALESCE((
               SELECT group_concat(
                 m.german_explanation || ' ' || COALESCE((
                   SELECT group_concat(json_extract(s.value, '$.word'), ' ')
                   FROM json_each(m.similar_words_json) s
                 ), ''),
                 ' '
               )
               FROM meanings m WHERE m.word_id = w.id
             ), ''),
             COALESCE((
               SELECT group_concat(e.german, ' ')
               FROM examples e
               JOIN meanings m ON m.id = e.meaning_id
               WHERE m.word_id = w.id
             ), '')
           FROM words w
           WHERE w.user_id = ? AND w.id IN (${list})`,
        )
        .bind(userId, ...ids),
    ])
  }
}

/** Deletes every synced row for one user, child tables first. */
async function wipeUser(db: D1Database, userId: string): Promise<void> {
  const wordRows = await db
    .prepare('SELECT id FROM words WHERE user_id = ?')
    .bind(userId)
    .all<{ id: string }>()
  const wordIds = wordRows.results.map((row) => row.id)
  for (const ids of chunk(wordIds, FTS_CHUNK)) {
    await db
      .prepare(`DELETE FROM words_fts WHERE word_id IN (${placeholders(ids.length)})`)
      .bind(...ids)
      .run()
  }
  const order = [
    'examples',
    'meanings',
    'section_words',
    'category_words',
    'saved_reading_texts',
    'watch_history',
    'followed_channels',
    'saved_playlists',
    'library_videos',
    'video_groups',
    'words',
    'sections',
    'categories',
  ]
  for (const table of order) {
    await db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).bind(userId).run()
  }
}

interface PendingRecord {
  record: Row
  key: Row
  entityId: string
  updatedAt: string
  deleted: boolean
}

function pendingFor(config: EntityConfig, record: Row): PendingRecord | null {
  const key: Row = {}
  for (const column of config.pk) {
    const value = record[column]
    if (value === undefined || value === null || value === '') return null
    key[column] = value
  }
  const updatedAt = typeof record.updated_at === 'string' ? record.updated_at : ''
  if (!updatedAt) return null
  return {
    record,
    key,
    entityId: config.entityId({ ...key, ...record }),
    updatedAt,
    deleted: record.deleted_at !== undefined && record.deleted_at !== null,
  }
}

async function applyRecord(
  db: D1Database,
  userId: string,
  deviceId: string,
  config: EntityConfig,
  pending: PendingRecord,
  meta: Meta | undefined,
  force = false,
): Promise<'applied' | 'skipped'> {
  if (!force && !wins(pending.updatedAt, deviceId, meta?.updated_at ?? null, meta?.device_id ?? null)) {
    return 'skipped'
  }

  // Primary keys are global. Never let a device push a row whose id already
  // belongs to someone else, even though the ids are random ULIDs.
  const keyWhere = config.pk.map((column) => `${column} = ?`).join(' AND ')
  const owner = await db
    .prepare(`SELECT user_id FROM ${config.table} WHERE ${keyWhere}`)
    .bind(...config.pk.map((column) => pending.key[column]))
    .first<{ user_id: string }>()
  if (owner && owner.user_id !== userId) return 'skipped'

  try {
    if (pending.deleted) {
      const where = config.pk.map((column) => `${column} = ?`).join(' AND ')
      await db
        .prepare(`DELETE FROM ${config.table} WHERE user_id = ? AND ${where}`)
        .bind(userId, ...config.pk.map((column) => pending.key[column]))
        .run()
    } else {
      const columns = ['user_id', ...config.columns]
      const values = config.columns.map((column) => {
        const value = pending.record[column]
        return value === undefined ? null : value
      })
      const updates = config.columns
        .filter((column) => !config.pk.includes(column))
        .map((column) => `${column} = excluded.${column}`)
        .join(', ')
      await db
        .prepare(
          `INSERT INTO ${config.table} (${columns.join(', ')})
           VALUES (${placeholders(columns.length)})
           ON CONFLICT(${config.pk.join(', ')}) DO UPDATE SET ${updates}`,
        )
        .bind(userId, ...values)
        .run()
    }
  } catch {
    // A row whose parent lost its own conflict cannot be written. It will be
    // skipped now and can be pushed again after the next full sync.
    return 'skipped'
  }

  await writeMeta(db, userId, config.entity, pending.entityId, pending.updatedAt, deviceId, pending.deleted)
  return 'applied'
}

interface PullResult {
  cursor: number
  reset: boolean
  hasMore: boolean
  changes: Record<string, Row[]>
}

async function snapshot(db: D1Database, userId: string): Promise<PullResult> {
  const changes: Record<string, Row[]> = {}
  const meta = await readAllMeta(db, userId)
  const live = new Map<string, Set<string>>()

  for (const config of ENTITIES) {
    const result = await db
      .prepare(`SELECT ${config.columns.join(', ')} FROM ${config.table} WHERE user_id = ?`)
      .bind(userId)
      .all<Row>()
    const ids = new Set<string>()
    const rows: Row[] = []
    for (const row of result.results) {
      const entityId = config.entityId(row)
      ids.add(entityId)
      rows.push({
        ...row,
        device_id: meta.get(`${config.entity}:${entityId}`)?.device_id ?? 'web',
      })
    }
    live.set(config.entity, ids)
    changes[config.entity] = rows
  }

  // Tombstones travel with the snapshot so a fresh device knows what was
  // deleted before it ever linked.
  for (const entry of meta.values()) {
    if (!entry.deleted) continue
    const config = ENTITY_BY_NAME.get(entry.entity)
    if (!config) continue
    if (live.get(config.entity)?.has(entry.entity_id)) continue
    changes[config.entity]?.push({
      ...config.keyFromId(entry.entity_id),
      updated_at: entry.updated_at,
      deleted_at: entry.updated_at,
      device_id: entry.device_id,
    })
  }

  const max = await db
    .prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM sync_changes WHERE user_id = ?')
    .bind(userId)
    .first<{ seq: number }>()

  return { cursor: max?.seq ?? 0, reset: true, hasMore: false, changes }
}

async function pull(db: D1Database, userId: string, since: number): Promise<PullResult> {
  if (since <= 0) return snapshot(db, userId)

  const minimum = await db
    .prepare('SELECT MIN(seq) AS seq FROM sync_changes WHERE user_id = ?')
    .bind(userId)
    .first<{ seq: number | null }>()
  if (minimum?.seq != null && since < minimum.seq - 1) {
    // The log was trimmed past this cursor; a snapshot is the only safe answer.
    return snapshot(db, userId)
  }

  const result = await db
    .prepare(
      `SELECT seq, entity, entity_id FROM sync_changes
       WHERE user_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?`,
    )
    .bind(userId, since, CHANGES_PER_PULL)
    .all<{ seq: number; entity: string; entity_id: string }>()

  // Multiple changes to one row collapse into its current state.
  const latest = new Map<string, { seq: number; entity: string; entityId: string }>()
  let cursor = since
  for (const change of result.results) {
    cursor = Math.max(cursor, change.seq)
    const key = `${change.entity}:${change.entity_id}`
    const existing = latest.get(key)
    if (!existing || existing.seq < change.seq) {
      latest.set(key, { seq: change.seq, entity: change.entity, entityId: change.entity_id })
    }
  }

  const changes: Record<string, Row[]> = {}
  for (const config of ENTITIES) {
    const entries = [...latest.values()].filter((entry) => entry.entity === config.entity)
    changes[config.entity] = []
    if (entries.length === 0) continue
    const meta = await readMetaMap(db, userId, config.entity, entries.map((entry) => entry.entityId))
    const liveIds = entries
      .filter((entry) => !meta.get(entry.entityId)?.deleted)
      .map((entry) => entry.entityId)
    const rows = await readRows(db, userId, config, liveIds)

    for (const entry of entries) {
      const entryMeta = meta.get(entry.entityId)
      if (entryMeta?.deleted) {
        changes[config.entity]?.push({
          ...config.keyFromId(entry.entityId),
          updated_at: entryMeta.updated_at,
          deleted_at: entryMeta.updated_at,
          device_id: entryMeta.device_id,
        })
        continue
      }
      const row = rows.get(entry.entityId)
      if (row) {
        changes[config.entity]?.push({
          ...row,
          device_id: entryMeta?.device_id ?? 'web',
        })
      }
    }
  }

  // Keep the feed bounded. Devices that fall behind get a snapshot instead.
  const count = await db
    .prepare('SELECT COUNT(*) AS n FROM sync_changes WHERE user_id = ?')
    .bind(userId)
    .first<{ n: number }>()
  if ((count?.n ?? 0) > KEEP_CHANGES) {
    const cutoff = await db
      .prepare(`SELECT seq FROM sync_changes WHERE user_id = ? ORDER BY seq DESC LIMIT 1 OFFSET ?`)
      .bind(userId, KEEP_CHANGES)
      .first<{ seq: number }>()
    if (cutoff?.seq != null) {
      await db
        .prepare('DELETE FROM sync_changes WHERE user_id = ? AND seq <= ?')
        .bind(userId, cutoff.seq)
        .run()
    }
  }

  return {
    cursor,
    reset: false,
    hasMore: result.results.length === CHANGES_PER_PULL,
    changes,
  }
}

const REPLACE_SESSION = '__replace__'
const REPLACE_SESSION_ID = 'session'

/** The replace run already applied for this user, if any. */
async function readReplaceSession(db: D1Database, userId: string): Promise<string | null> {
  const row = await db
    .prepare('SELECT updated_at FROM sync_meta WHERE user_id = ? AND entity = ? AND entity_id = ?')
    .bind(userId, REPLACE_SESSION, REPLACE_SESSION_ID)
    .first<{ updated_at: string }>()
  return row?.updated_at ?? null
}

export const syncRoutes = new Hono<AppEnv>()

syncRoutes.post('/', requireUser, async (c) => {
  const body = await readJson(c.req.raw, syncRequestSchema)
  const userId = c.get('userId')!
  const db = c.env.DB
  const deviceId = body.deviceId.trim() || 'unknown'

  // A replace run wipes once and then force-applies every chunk the device
  // sends: the wiped rows leave tombstones behind, and those must not beat the
  // replacement rows just because the device edited them earlier.
  let forced = false
  if (body.replace) {
    forced = true
    const session = body.replaceId ?? ''
    const previous = await readReplaceSession(db, userId)
    if (!session || previous !== session) {
      await wipeUser(db, userId)
      if (session) {
        await writeMeta(db, userId, REPLACE_SESSION, REPLACE_SESSION_ID, session, deviceId, false)
      }
    }
  }

  let applied = 0
  let skipped = 0
  const touchedWords = new Set<string>()

  for (const config of ENTITIES) {
    const records = body.push[config.entity]
    if (!records?.length) continue
    const pending = records
      .map((record) => pendingFor(config, record))
      .filter((entry): entry is PendingRecord => entry !== null)
    skipped += records.length - pending.length
    if (pending.length === 0) continue
    const meta = await readMetaMap(db, userId, config.entity, pending.map((entry) => entry.entityId))

    for (const entry of pending) {
      const outcome = await applyRecord(
        db,
        userId,
        deviceId,
        config,
        entry,
        meta.get(entry.entityId),
        forced,
      )
      if (outcome === 'skipped') {
        skipped += 1
        continue
      }
      applied += 1
      meta.set(entry.entityId, {
        entity_id: entry.entityId,
        updated_at: entry.updatedAt,
        device_id: deviceId,
        deleted: entry.deleted ? 1 : 0,
      })
      if (config.entity === 'words' && typeof entry.record.id === 'string') {
        touchedWords.add(entry.record.id)
      }
      if (config.entity === 'meanings' && typeof entry.record.word_id === 'string') {
        touchedWords.add(entry.record.word_id)
      }
      if (config.entity === 'examples' && typeof entry.record.meaning_id === 'string') {
        const owner = await db
          .prepare('SELECT word_id FROM meanings WHERE id = ? AND user_id = ?')
          .bind(entry.record.meaning_id, userId)
          .first<{ word_id: string }>()
        if (owner?.word_id) touchedWords.add(owner.word_id)
      }
    }
  }

  if (touchedWords.size > 0) {
    await reindexWords(db, userId, [...touchedWords])
  }

  const result = await pull(db, userId, body.since)
  return c.json(
    {
      cursor: result.cursor,
      reset: result.reset,
      hasMore: result.hasMore,
      applied,
      skipped,
      changes: result.changes,
    },
    200,
    { 'Cache-Control': 'no-store' },
  )
})

/** Cheap status endpoint for the Settings screen. */
syncRoutes.get('/', requireUser, async (c) => {
  const userId = c.get('userId')!
  const db = c.env.DB
  const [cursor, lastChange] = await Promise.all([
    db
      .prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM sync_changes WHERE user_id = ?')
      .bind(userId)
      .first<{ seq: number }>(),
    db
      .prepare('SELECT MAX(created_at) AS at FROM sync_changes WHERE user_id = ?')
      .bind(userId)
      .first<{ at: string | null }>(),
  ])
  return c.json(
    { cursor: cursor?.seq ?? 0, lastChangeAt: lastChange?.at ?? null },
    200,
    { 'Cache-Control': 'no-store' },
  )
})

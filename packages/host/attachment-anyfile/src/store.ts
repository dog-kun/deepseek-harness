/** Content-addressed, owner-private any-file attachment storage. @module @deepseek-ai/dsh-host-attachment-anyfile/store */

import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { chmod, link, mkdir, open, readFile, unlink } from 'node:fs/promises'
import { dirname, join, parse, resolve } from 'node:path'
import {
  AttachmentError,
  AttachmentId as BrandAttachmentId,
} from '@deepseek-ai/dsh-attachment'
import type {
  AnyFileAttachmentLimits,
  AnyFileAttachmentRef,
  AnyFileDisposition,
  AnyFileFamily,
  SaveAnyFileAttachment,
  StoredAnyFileAttachment,
} from './types.ts'
import { extractText, familyOf } from './extract.ts'

const ID_PATTERN = /^sha256:([a-f0-9]{64})$/
const durableHomes = new Set<string>()

/** Default any-file inline threshold (PRD §10: 12000 chars above which summary/ref kicks in). */
export const DEFAULT_INLINE_THRESHOLD = 12_000
/** Default any-file inline parenthetical budget for the model-visible fenced block (PRD §10). */
export const DEFAULT_MAX_INLINE_CHARS = 12_000
/** Default per-file max bytes (PRD §10: 20 MiB). */
export const DEFAULT_MAX_FILE_BYTES = 20 * 1024 * 1024
/** Default max files per message (PRD §10). */
export const DEFAULT_MAX_FILES_PER_MESSAGE = 10
/** Default text-family media type prefixes accepted for inline extraction. */
export const DEFAULT_TEXT_FAMILY_MEDIA_TYPES: readonly string[] = [
  'text/', 'application/json', 'application/xml', 'application/javascript',
  'application/x-yaml', 'application/x-latex', 'application/x-sh',
  'application/x-sql', 'application/xhtml+xml',
]

function digest(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex')
}

/**
 * Strip the local path from a caller-declared display name. The store must
 * keep only the leaf, on both POSIX and Windows separators (a stored name
 * with a leaked `/home/user/...` path leaks into the persisted reference and
 * the session log). Mirrors the {@link LocalAttachmentStore} `displayName`
 * for the same reason — re-implemented here to avoid coupling this package's
 * build-time reference graph onto the image-only sibling.
 */
function displayName(value: string | undefined): string | undefined {
  if (value === undefined) return undefined
  const leaf = value.slice(Math.max(value.lastIndexOf('/'), value.lastIndexOf('\\')) + 1)
  const clean = leaf.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 255)
  return clean === '' ? undefined : clean
}

function objectPath(root: string, sha256: string): string {
  return join(root, 'objects', sha256.slice(0, 2), sha256)
}

function ensureReference(ref: AnyFileAttachmentRef): string {
  const match = ID_PATTERN.exec(String(ref.attachmentId))
  if (match?.[1] === undefined) throw new AttachmentError('Attachment reference is invalid.', 'INVALID_ATTACHMENT_REF')
  return match[1]
}

function leafExtension(name: string | undefined): string | undefined {
  if (name === undefined) return undefined
  const leaf = name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1)
  const dot = leaf.lastIndexOf('.')
  return dot < 0 ? undefined : leaf.slice(dot + 1)
}

/**
 * Decide the disposition for one file given its extracted text length and
 * the deployment-resolved policy. Stable: identical inputs always yield the
 * identical disposition, so a replayed checkpoint reads back the same
 * `reference`/`inline`/`summary` decision.
 *
 * @param family - resolved file family.
 * @param textChars - UTF-8 character count of fully-extracted text.
 * @param limits - resolved admission policy.
 * @returns the disposition recorded into the reference.
 */
export function decideDisposition(
  family: AnyFileFamily,
  textChars: number,
  limits: AnyFileAttachmentLimits,
): AnyFileDisposition {
  // The family is the primary policy key for future milestone overrides
  // (PDF/office/spark may get their own thresholds) — M0 routes purely on
  // extracted text length, but the parameter stays in the signature so the
  // decision surface stays stable when the extractors ship.
  void family
  // Binary / no extractable text — record `reference` only; the model
  // sees a fenced placeholder describing the file by name and bytes.
  if (textChars === 0) return 'reference'
  if (textChars <= limits.inlineThreshold) return 'inline'
  return 'summary'
}

/**
 * Format the prefix header text that the inline/summary block presents to
 * the model. This is structural metadata; the actual extracted body is
 * fenced separately by the session/conversation layer.
 */
export function inlineHeader(ref: AnyFileAttachmentRef): string {
  const name = ref.name ?? '(unnamed)'
  const lines = [
    `📎 attached file: ${name}`,
    `  media-type: ${ref.mediaType}`,
    `  family: ${ref.family}`,
    `  bytes: ${ref.bytes}`,
  ]
  if (ref.textChars > 0) lines.push(`  text-chars (extracted): ${ref.textChars}`)
  lines.push(`  disposition: ${ref.disposition}`)
  return lines.join('\n')
}

/**
 * Run the full admission policy for one any-file payload without touching storage.
 * Confirms the byte limit; family classification never throws.
 *
 * @param input - raw bytes and declared metadata.
 * @param limits - resolved storage policy.
 */
export async function validateAnyFile(
  input: SaveAnyFileAttachment,
  limits: AnyFileAttachmentLimits,
): Promise<void> {
  if (input.data.byteLength === 0) {
    throw new AttachmentError('File is empty.', 'INVALID_FILE')
  }
  if (input.data.byteLength > limits.maxFileBytes) {
    throw new AttachmentError('File exceeds the configured byte limit.', 'FILE_TOO_LARGE')
  }
  if (!input.mediaType || input.mediaType.trim() === '') {
    throw new AttachmentError('File media type is missing.', 'INVALID_FILE')
  }
}

/**
 * Make a directory's entries durable (sync the directory handle). POSIX only.
 * @see LocalAttachmentStore — re-implemented rather than cross-imported.
 */
async function syncDirectory(path: string): Promise<void> {
  /* v8 ignore next -- Windows cannot open directory handles; NTFS metadata journaling owns entry durability there. */
  if (process.platform === 'win32') return
  /* v8 ignore start -- Windows cannot exercise directory fsync; POSIX behavior tests enforce this peer. */
  const handle = await open(path, constants.O_RDONLY)
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
  /* v8 ignore stop */
}

/**
 * Create one private directory tree and persist every ancestor entry up to a
 * caller-vouched durable boundary. The walk does not trust `mkdir`'s
 * "already existed": a concurrent first save may create a level this process
 * then merely observes; "already existed" is not "already durable".
 */
async function ensureDurableDirectory(path: string, boundary: string): Promise<void> {
  const target = resolve(path)
  const stop = resolve(boundary)
  await mkdir(target, { recursive: true, mode: 0o700 })
  await chmod(target, 0o700)
  let level = target
  while (level !== stop) {
    const parent = dirname(level)
    await syncDirectory(parent)
    /* v8 ignore next -- filesystem-root guard: callers pass a boundary that is an ancestor of path, so the walk reaches it first. */
    if (parent === level) return
    level = parent
  }
}

/**
 * Establish this process's proof that one DSH_HOME entry and every ancestor
 * below the filesystem root are durable. Mere existence is insufficient.
 */
async function ensureDurableHome(path: string): Promise<string> {
  const home = resolve(path)
  if (!durableHomes.has(home)) {
    await ensureDurableDirectory(home, parse(home).root)
    durableHomes.add(home)
  }
  return home
}

/**
 * Save and content-address one any-file payload below the versioned root. The
 * store computes the sha256 digest, atomically links the bytes into the
 * `objects/` bucket, and reports the durable {@link AnyFileAttachmentRef}.
 *
 * @param config.root - absolute `DSH_HOME/attachments-anyfile/v1` root.
 * @param input - raw bytes and declared metadata.
 * @param limits - resolved admission policy.
 * @returns durable content-addressed reference with the disposition decision.
 */
export async function saveAnyFile(
  root: string,
  input: SaveAnyFileAttachment,
  limits: AnyFileAttachmentLimits,
): Promise<AnyFileAttachmentRef> {
  await validateAnyFile(input, limits)
  const mediaType = input.mediaType.trim().toLowerCase()
  const ext = leafExtension(input.name)
  const family = familyOf(mediaType, ext)
  const text = family === 'text' ? extractText(input.data, family) : ''
  // The disposition is recorded once at admission and preserved across replay,
  // so the conversation compaction layer can trust the ref without re-deriving.
  const disposition = decideDisposition(family, text.length, limits)
  const sha256 = digest(input.data)
  const bucket = join(root, 'objects', sha256.slice(0, 2))
  const staging = join(root, 'tmp')
  const boundary = await ensureDurableHome(dirname(dirname(resolve(root))))
  await ensureDurableDirectory(bucket, boundary)
  await ensureDurableDirectory(staging, boundary)
  const temporary = join(staging, randomUUID())
  const target = objectPath(root, sha256)
  let handle
  try {
    handle = await open(temporary, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600)
    await handle.writeFile(input.data)
    await handle.sync()
    await handle.close()
    handle = undefined
    try {
      await link(temporary, target)
    } catch (error) {
      /* v8 ignore next -- Private same-filesystem directories make EEXIST the only recoverable link race. */
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error
      const existing = new Uint8Array(await readFile(target))
      if (digest(existing) !== sha256) throw new AttachmentError('Stored attachment failed integrity verification.', 'ATTACHMENT_CORRUPT')
    }
    await syncDirectory(bucket)
    await syncDirectory(join(root, 'objects'))
    await unlink(temporary)
  } catch (error) {
    /* v8 ignore next -- A descriptor can remain open only when the underlying write/sync/close operation fails. */
    if (handle !== undefined) await handle.close().catch(
      /* v8 ignore next -- Close failure is superseded by the storage operation that entered cleanup. */
      () => {},
    )
    await unlink(temporary).catch(
      /* v8 ignore next -- The callback requires a second independent staging-unlink failure. */
      (cleanupError: unknown) => {
        /* v8 ignore next -- Cleanup is best-effort only for a staging file already removed by a failed operation. */
        if (!(cleanupError instanceof Error && 'code' in cleanupError && cleanupError.code === 'ENOENT')) throw cleanupError
      },
    )
    if (error instanceof AttachmentError) throw error
    throw new AttachmentError('Unable to persist any-file attachment.', 'ATTACHMENT_WRITE_FAILED', { cause: error })
  }
  const name = displayName(input.name)
  return {
    attachmentId: BrandAttachmentId(`sha256:${sha256}`),
    mediaType,
    bytes: input.data.byteLength,
    family,
    textChars: text.length,
    disposition,
    ...(name !== undefined ? { name } : {}),
  }
}

/**
 * Read and verify one content-addressed any-file. The digest proves the bytes
 * match admission; the ref's metadata should match on a clean replay.
 *
 * @param config.root - absolute `DSH_HOME/attachments-anyfile/v1` root.
 * @param ref - reference recorded in the session log.
 * @param limits - resolved admission policy (for re-deriving the disposition on the verify path).
 * @param signal - optional cancellation.
 * @returns verified bytes, canonical reference, and best-effort extracted text.
 * @throws the signal reason when aborted, or an AttachmentError when verification fails.
 */
export async function readAnyFile(
  root: string,
  ref: AnyFileAttachmentRef,
  limits: AnyFileAttachmentLimits,
  signal?: AbortSignal,
): Promise<StoredAnyFileAttachment> {
  signal?.throwIfAborted()
  const sha256 = ensureReference(ref)
  let data: Uint8Array
  try {
    data = new Uint8Array(await readFile(objectPath(root, sha256), { signal }))
  } catch (error) {
    signal?.throwIfAborted()
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') throw new AttachmentError('Attachment object is missing.', 'ATTACHMENT_NOT_FOUND')
    throw new AttachmentError('Unable to read any-file attachment.', 'ATTACHMENT_READ_FAILED', { cause: error })
  }
  signal?.throwIfAborted()
  if (digest(data) !== sha256) throw new AttachmentError('Stored attachment failed integrity verification.', 'ATTACHMENT_CORRUPT')
  // Re-derive the file family and extracted text. The ref carries the
  // disposition already, so the read path doesn't re-decide; but the
  // extractText output must match for a clean replay.
  const family = familyOf(ref.mediaType, leafExtension(ref.name))
  const text = extractText(data, family)
  signal?.throwIfAborted()
  if (data.byteLength !== ref.bytes || family !== ref.family || text.length !== ref.textChars) {
    throw new AttachmentError('Stored attachment metadata does not match its reference.', 'ATTACHMENT_CORRUPT')
  }
  // The limits argument is accepted so callers can re-derive disposition on a
  // policy change, but a stable replay never overrides the stored decision.
  void limits
  return { ref, data, text }
}

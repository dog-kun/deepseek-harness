/** Durable any-file attachment backend rooted below `DSH_HOME`.
 * The any-file counterpart to the image-only {@link LocalAttachmentStore}:
 * content-addresses any binary, extracts best-effort text, and records a stable
 * inline/summary/reference disposition at admission so the conversation
 * compaction layer can trust the ref without re-deriving. Zero-invasion: it
 * is a new cordis `Service` named `anyFileAttachments`, not extending the
 * image-only `ctx.attachments`, `ContentBlockMap`, or the LLM adapter.
 * @module @deepseek-ai/dsh-host-attachment-anyfile
 */

import { join, resolve } from 'node:path'
import { Context, Service } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import type {
  AnyFileAttachmentLimits,
  AnyFileAttachmentRef,
  SaveAnyFileAttachment,
  StoredAnyFileAttachment,
} from './types.ts'
import {
  DEFAULT_INLINE_THRESHOLD,
  DEFAULT_MAX_FILE_BYTES,
  DEFAULT_MAX_FILES_PER_MESSAGE,
  DEFAULT_MAX_INLINE_CHARS,
  DEFAULT_TEXT_FAMILY_MEDIA_TYPES,
  readAnyFile,
  saveAnyFile,
  validateAnyFile,
} from './store.ts'

export { familyOf } from './extract.ts'
export type {
  AnyFileAttachmentId,
  AnyFileAttachmentLimits,
  AnyFileAttachmentRef,
  AnyFileDisposition,
  AnyFileFamily,
  SaveAnyFileAttachment,
  StoredAnyFileAttachment,
} from './types.ts'
export {
  DEFAULT_INLINE_THRESHOLD,
  DEFAULT_MAX_FILE_BYTES,
  DEFAULT_MAX_FILES_PER_MESSAGE,
  DEFAULT_MAX_INLINE_CHARS,
  DEFAULT_TEXT_FAMILY_MEDIA_TYPES,
  decideDisposition,
  readAnyFile,
  saveAnyFile,
  validateAnyFile,
} from './store.ts'
export { inlineHeader } from './store.ts'

/** Local any-file backend configuration. */
export interface Config {
  /** Explicit harness home; omitted follows `DSH_HOME`, then `~/.dsh`. */
  dshHome?: string
  /** Maximum encoded bytes accepted for one any-file. */
  maxFileBytes?: number
  /** Maximum any-file count accepted in one submitted message. */
  maxFilesPerMessage?: number
  /** Inline injection parenthetical budget (maximum chars the model sees inside the fence). */
  maxInlineChars?: number
  /** Above this extracted-char count the inline body is replaced by a summary placeholder. */
  inlineThreshold?: number
  /** Optional media-type allow-list override for the text-family admission predicates. */
  textFamilyMediaTypes?: string[]
}

/** Register the `anyFileAttachments` service on the cordis Context. */
declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Content-addressed any-file attachment backend. */
    anyFileAttachments: AnyFileAttachmentStore
  }
}

/**
 * Persistent, content-addressed, any-file attachment store. Implements the
 * M0 seam: durable commit-keyed SHA-256 storage, text-family extraction,
 * stable disposition recording. M1 (PDF), M2 (office), M3 (presentations),
 * M4 (spark) plug their extractors into {@link saveAnyFile}/`readAnyFile`
 * `extract.ts` only — this class's surface stays stable across milestones.
 */
export class AnyFileAttachmentStore extends Service {
  static Config: z<Config> = z.object({
    dshHome: z.string(),
    maxFileBytes: z.number().step(1).min(1).default(DEFAULT_MAX_FILE_BYTES),
    maxFilesPerMessage: z.number().step(1).min(1).default(DEFAULT_MAX_FILES_PER_MESSAGE),
    maxInlineChars: z.number().step(1).min(1).default(DEFAULT_MAX_INLINE_CHARS),
    inlineThreshold: z.number().step(1).min(1).default(DEFAULT_INLINE_THRESHOLD),
    textFamilyMediaTypes: z.array(z.string()).default([...DEFAULT_TEXT_FAMILY_MEDIA_TYPES]),
  })

  /** Absolute versioned storage root: `$DSH_HOME/attachments-anyfile/v1`. */
  readonly root: string
  readonly limits: AnyFileAttachmentLimits

  constructor(ctx: Context, config: Config) {
    super(ctx, 'anyFileAttachments')
    this.root = resolve(
      join(resolveDshHome(config.dshHome), 'attachments-anyfile', 'v1'),
    )
    this.limits = Object.freeze({
      maxFileBytes: config.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES,
      maxFilesPerMessage: config.maxFilesPerMessage ?? DEFAULT_MAX_FILES_PER_MESSAGE,
      maxInlineChars: config.maxInlineChars ?? DEFAULT_MAX_INLINE_CHARS,
      inlineThreshold: config.inlineThreshold ?? DEFAULT_INLINE_THRESHOLD,
      textFamilyMediaTypes: Object.freeze(
        config.textFamilyMediaTypes ?? DEFAULT_TEXT_FAMILY_MEDIA_TYPES,
      ),
    })
  }

  /**
   * Validate one any-file without persisting it. Batch callers validate every
   * member before saving any member — matches the image-only store's contract.
   */
  async validateAnyFile(input: SaveAnyFileAttachment): Promise<void> {
    await validateAnyFile(input, this.limits)
  }

  /**
   * Validate and durably commit one any-file before its owning session event is
   * appended. Reports a content-addressed {@link AnyFileAttachmentRef} with the
   * stable disposition decision recorded once at admission.
   */
  async saveAnyFile(input: SaveAnyFileAttachment): Promise<AnyFileAttachmentRef> {
    return saveAnyFile(this.root, input, this.limits)
  }

  /**
   * Read one content-addressed any-file, verify the digest matches the
   * reference, and re-derive its extracted text. The stored disposition is
   * preserved in the returned ref so a replayed checkpoint reads back the same
   * inline/summary/reference decision stable across the conversation lifetime.
   */
  async readAnyFile(
    ref: AnyFileAttachmentRef,
    signal?: AbortSignal,
  ): Promise<StoredAnyFileAttachment> {
    return readAnyFile(this.root, ref, this.limits, signal)
  }
}

export default AnyFileAttachmentStore

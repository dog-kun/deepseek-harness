/** Any-file attachment vocabulary. @module @deepseek-ai/dsh-host-attachment-anyfile/types */

import type { AttachmentId } from '@deepseek-ai/dsh-attachment'

/** Opaque, durable identifier for one stored any-file object (`sha256:<digest>`). */
export type AnyFileAttachmentId = AttachmentId

/**
 * Disposition of an any-file attachment: whether its text body was inlined
 * into the prompt, a summary placeholder was substituted, or it was passed
 * by reference only (binary / too large to inline). Stable string codes drive
 * the client card UI and the persisted session log.
 */
export type AnyFileDisposition = 'inline' | 'summary' | 'reference'

/**
 * Family classification for storage and policy. `binary` covers everything not
 * in the `text` family (code/markdown/text/csv/tsv/html/xml/log/json/yaml,
 * LaTeX, TeX). `office` is a marker for spreadsheet/worksheet and word-processing
 * documents. `spark` is the lucko/spark profiler export family. The family
 * decides the M-stage text-extraction pipeline and the default threshold.
 */
export type AnyFileFamily =
  | 'text'
  | 'pdf'
  | 'office-spreadsheet'
  | 'office-word'
  | 'spark'
  | 'binary'

/** Serializable durable metadata for one stored any-file object. */
export interface AnyFileAttachmentRef {
  /** Opaque content-addressed identifier; never a filesystem path or bearer URL. */
  attachmentId: AnyFileAttachmentId
  /** Original media type as declared by the uploader, normalized to lowercase. */
  mediaType: string
  /** Exact stored byte length. */
  bytes: number
  /** Original display name stripped of local path information (leaf only, ≤255 chars). */
  name?: string
  /** Semantic family resolved at admission from media type + name sniffing. */
  family: AnyFileFamily
  /** Best-effort UTF-8 text length of fully-extracted content (pre-threshold). 0 means no extractable text. */
  textChars: number
  /** Final inline decision recorded at admission; stable across replay. */
  disposition: AnyFileDisposition
}

/**
 * Request to validate and durably commit one any-file object.
 * The media type MUST be normalized lowercase; binary payloads are accepted
 * as-is (the store content-addresses them but extraction returns empty text).
 */
export interface SaveAnyFileAttachment {
  /** Raw bytes of the file content. */
  data: Uint8Array
  /** Caller-declared media type, lowercased by the client (e.g. 'text/plain', 'application/pdf'). */
  mediaType: string
  /** Optional browser display name; never interpreted as a path. */
  name?: string
}

/** Verified bytes and canonical reference returned after digest validation. */
export interface StoredAnyFileAttachment {
  ref: AnyFileAttachmentRef
  /** Verified stored bytes (re-hashed against `ref.attachmentId`). */
  data: Uint8Array
  /** Best-effort extracted UTF-8 text body. Empty string for binaries with no extraction. */
  text: string
}

/** Deployment-resolved admission policy for any-file uploads. */
export interface AnyFileAttachmentLimits {
  /** Maximum encoded bytes accepted for one file. */
  maxFileBytes: number
  /** Maximum file count accepted in one submitted message. */
  maxFilesPerMessage: number
  /** Inline injection parenthetical budget (see design: model sees this many extracted chars before summary truncation). */
  maxInlineChars: number
  /**
   * Above this extracted-char count the inline body is replaced by a
   * summary placeholder, unless forced inline by disposition override.
   * Defaults to the model-quotient-derived setting (12000 from PRD).
   */
  inlineThreshold: number
  /** Media-type allow-list for text-family inline (content-type prefixes). */
  textFamilyMediaTypes: readonly string[]
}

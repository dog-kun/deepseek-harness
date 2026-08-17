/** Best-effort text extraction for any-file attachments.
 * M0 implements the text family; PDF/office/spark are staged for M1–M4.
 * @module @deepseek-ai/dsh-host-attachment-anyfile/extract
 */

import type { AnyFileFamily } from './types.ts'

/** Category of a media type string resolved against {@link AnyFileFamily}. */
export type FamilyKind = AnyFileFamily

/**
 * Map one declared media type (optionally cross-checked with the leaf file
 * name's extension) to its semantic {@link AnyFileFamily}. The mapping is the
 * single source of truth for the M-stage routing decisions.
 *
 * @param mediaType - lowercased media type (e.g. 'text/plain', 'application/pdf').
 * @param ext - optional leaf file extension (without dot, lowercased).
 * @returns the resolved family ('binary' if unrecognized).
 */
export function familyOf(mediaType: string, ext?: string): AnyFileFamily {
  const mt = mediaType.trim().toLowerCase()
  // Text family: anything starting with 'text/' outside the binary-ish set,
  // plus selected 'application/' types that are text-shaped.
  if (mt.startsWith('text/')) {
    // XML and HTML are text-family (we read their raw markup; pretty extraction
    // is a later refinement). CSV/TSV/calendar fall here too.
    return 'text'
  }
  if (mt === 'application/json' || mt === 'application/xml'
    || mt === 'application/xhtml+xml' || mt === 'application/javascript'
    || mt === 'application/x-yaml' || mt === 'application/x-latex'
    || mt === 'application/x-sh' || mt === 'application/x-sql') {
    return 'text'
  }
  if (mt === 'application/pdf') return 'pdf'

  // Office families — distinguish spreadsheet (SheetJS territory) from
  // word-processing (mammoth territory) by media type first, then extension.
  // OOXML containers and the OOXML media types.
  if (mt === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    || mt === 'application/vnd.ms-excel'
    || mt === 'application/vnd.oasis.opendocument.spreadsheet'
    || mt === 'application/vnd.openxmlformats-officedocument.spreadsheetml.template'
    || mt === 'text/csv' || mt === 'text/tab-separated-values') {
    // CSV/TSV are spreadsheets in spirit (row/column), but small enough to
    // pass through raw text in M0; classify by row count later.
    return 'office-spreadsheet'
  }
  if (mt === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    || mt === 'application/msword'
    || mt === 'application/vnd.oasis.opendocument.text'
    || mt === 'application/vnd.openxmlformats-officedocument.wordprocessingml.template'
    || mt === 'application/rtf') {
    return 'office-word'
  }

  // Old-format Office containers that zip can untangle but are ambiguous; defer to extension.
  // .doc/.xls/.ppt legacy binaries from the legacy app family.
  if (mt === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    || mt === 'application/vnd.ms-powerpoint'
    || mt === 'application/vnd.oasis.opendocument.presentation') {
    return 'office-word' // presentations are read paragraph-by-paragraph (M3+)
  }

  // Spark profiler exports (lucko/spark): JSON inside a .sparkprofile/
  // .sparkprofiling zip. Own family so the client can switch to the dedicated viewer.
  if (mt === 'application/vnd.lucko.spark+json'
    || mt === 'application/x-sparkprofile') {
    return 'spark'
  }

  // Extension tie-breakers for vague octet-stream or empty media types.
  const x = (ext ?? '').replace(/^\./, '').toLowerCase()
  if (x === 'pdf') return 'pdf'
  if (x === 'xlsx' || x === 'xls' || x === 'ods' || x === 'csv' || x === 'tsv') return 'office-spreadsheet'
  if (x === 'docx' || x === 'doc' || x === 'odt' || x === 'rtf' || x === 'pptx' || x === 'ppt' || x === 'odp') return 'office-word'
  if (x === 'sparkprofile' || x === 'sparkprofiling') return 'spark'
  if (['md', 'markdown', 'txt', 'log', 'ts', 'tsx', 'js', 'jsx', 'cjs', 'mjs',
    'json', 'yml', 'yaml', 'xml', 'html', 'htm', 'css', 'scss', 'less',
    'py', 'rb', 'go', 'rs', 'java', 'kt', 'c', 'cc', 'cpp', 'h', 'hpp',
    'cs', 'php', 'swift', 'lua', 'sh', 'bash', 'zsh', 'fish', 'ps1', 'psm1',
    'sql', 'tex', 'toml', 'ini', 'cfg', 'conf', 'sass', 'styl', 'vue', 'svelte',
    'elm', 'clj', 'lisp', 'scala', 'gradle', 'groovy', 'dart', 'proto', 'graphql',
    'gql', 'r', 'pl', 'pm', 'tex', 'csv', 'tsv', 'env'].includes(x)) {
    return 'text'
  }

  return 'binary'
}

/**
 * Extract best-effort UTF-8 text from a stored file's bytes according to its
 * {@link FamilyKind}. M0 implements the `text` family fully; every other
 * family returns an empty string and the disposition falls back to
 * `reference` in the store. M1 (PDF), M2 (office), M3 (presentations),
 * M4 (spark) will plug their extractors in here without changing the seam.
 *
 * The extractor never throws on a decode error — partial text is better than
 * a dropped attachment — but UTF-8 sequences with replacement characters can
 * trigger the disposition-to-reference fallback at the store boundary.
 *
 * @param data - stored bytes.
 * @param family - resolved {@link FamilyKind}.
 * @returns best-effort UTF-8 string (empty for unsupported families in M0).
 */
export function extractText(data: Uint8Array, family: AnyFileFamily): string {
  if (family === 'text') {
    // UTF-8 decode with replacement characters: a half-broken file still
    // yields something and the disposition decides whether it's worth inlining.
    try {
      return new TextDecoder('utf-8', { fatal: false }).decode(data)
    } catch {
      return ''
    }
  }
  // M1–M4 pipeline seats. Each returns empty in M0 so the store reports the
  // correct "no extractable text" and prefers `reference`; this keeps the
  // round-trip stable while the extractors ship in their own milestones.
  // PDF (M1) will use pdf-parse-compatible parsing here.
  // office-spreadsheet (M2) will use SheetJS here.
  // office-word (M3) will use mammoth here.
  // spark (M4) will JSON-parse the embedded profiler dump here.
  return ''
}

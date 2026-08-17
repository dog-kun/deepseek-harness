import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { rm, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AttachmentId } from '@deepseek-ai/dsh-attachment'
import {
  DEFAULT_INLINE_THRESHOLD,
  DEFAULT_MAX_FILE_BYTES,
  DEFAULT_TEXT_FAMILY_MEDIA_TYPES,
  decideDisposition,
  familyOf,
  inlineHeader,
  readAnyFile,
  saveAnyFile,
  validateAnyFile,
} from '../src/index.ts'
import type {
  AnyFileAttachmentLimits,
  AnyFileAttachmentRef,
  SaveAnyFileAttachment,
} from '../src/index.ts'

const LIMITS: AnyFileAttachmentLimits = {
  maxFileBytes: DEFAULT_MAX_FILE_BYTES,
  maxFilesPerMessage: 10,
  maxInlineChars: DEFAULT_INLINE_THRESHOLD,
  inlineThreshold: DEFAULT_INLINE_THRESHOLD,
  textFamilyMediaTypes: DEFAULT_TEXT_FAMILY_MEDIA_TYPES,
}

function saveInput(text: string, mediaType: string, name?: string): SaveAnyFileAttachment {
  const input: SaveAnyFileAttachment = {
    data: new TextEncoder().encode(text),
    mediaType,
  }
  if (name !== undefined) input.name = name
  return input
}

describe('attachment-anyfile store: family classification', () => {
  it('routes text/plain to the text family', () => {
    expect(familyOf('text/plain')).toBe('text')
    expect(familyOf('text/markdown')).toBe('text')
    expect(familyOf('TEXT/CSV')).toBe('text')
  })
  it('routes application/json/xml/yaml to the text family', () => {
    expect(familyOf('application/json')).toBe('text')
    expect(familyOf('application/xml')).toBe('text')
    expect(familyOf('application/x-yaml')).toBe('text')
  })
  it('routes application/pdf to pdf', () => {
    expect(familyOf('application/pdf')).toBe('pdf')
    expect(familyOf('application/octet-stream', 'pdf')).toBe('pdf')
  })
  it('routes OOXML spreadsheet to office-spreadsheet', () => {
    expect(familyOf('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))
      .toBe('office-spreadsheet')
    expect(familyOf('application/vnd.ms-excel')).toBe('office-spreadsheet')
  })
  it('routes OOXML word/treatment to office-word', () => {
    expect(familyOf('application/vnd.openxmlformats-officedocument.wordprocessingml.document'))
      .toBe('office-word')
    expect(familyOf('application/msword')).toBe('office-word')
  })
  it('routes spark export media types to spark', () => {
    expect(familyOf('application/vnd.lucko.spark+json')).toBe('spark')
    expect(familyOf('application/octet-stream', 'sparkprofile')).toBe('spark')
    expect(familyOf('application/octet-stream', 'sparkprofiling')).toBe('spark')
  })
  it('falls back to binary on unrecognized media types', () => {
    expect(familyOf('application/x-foo-bar-binary')).toBe('binary')
    expect(familyOf('')).toBe('binary')
  })
})

describe('attachment-anyfile store: disposition', () => {
  it('records reference for zero extractable text', () => {
    expect(decideDisposition('binary', 0, LIMITS)).toBe('reference')
  })
  it('records inline for short text under the threshold', () => {
    expect(decideDisposition('text', 100, LIMITS)).toBe('inline')
    expect(decideDisposition('text', LIMITS.inlineThreshold, LIMITS)).toBe('inline')
  })
  it('records summary for text above the threshold', () => {
    expect(decideDisposition('text', LIMITS.inlineThreshold + 1, LIMITS)).toBe('summary')
    expect(decideDisposition('text', 100_000, LIMITS)).toBe('summary')
  })
  it('is stable: identical inputs produce identical dispositions', () => {
    for (let n = 0; n <= 12_001; n += 173) {
      const result = decideDisposition('text', n, LIMITS)
      if (n === 0) expect(result).toBe('reference')
      else if (n <= LIMITS.inlineThreshold) expect(result).toBe('inline')
      else expect(result).toBe('summary')
    }
  })
})

describe('attachment-anyfile store: validation', () => {
  it('rejects empty files', async () => {
    await expect(validateAnyFile(
      { data: new Uint8Array(0), mediaType: 'text/plain' },
      LIMITS,
    )).rejects.toMatchObject({ code: 'INVALID_FILE' })
  })
  it('rejects files above the byte limit', async () => {
    const big = { data: new Uint8Array(LIMITS.maxFileBytes + 1), mediaType: 'text/plain' }
    await expect(validateAnyFile(big, LIMITS)).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' })
  })
  it('rejects files with missing media type', async () => {
    await expect(validateAnyFile(
      { data: new TextEncoder().encode('x'), mediaType: '   ' },
      LIMITS,
    )).rejects.toMatchObject({ code: 'INVALID_FILE' })
  })
  it('accepts a small valid text file', async () => {
    await expect(validateAnyFile(saveInput('hi', 'text/plain'), LIMITS)).resolves.toBeUndefined()
  })
})

describe('attachment-anyfile store: round-trip', () => {
  let root: string
  let cleanup: () => Promise<void>

  beforeEach(async () => {
    const base = await mkdtemp(join(tmpdir(), 'dsh-anyfile-'))
    root = join(base, 'attachments-anyfile', 'v1')
    cleanup = () => rm(base, { recursive: true, force: true })
  })

  afterEach(async () => {
    await cleanup()
  })

  it('saves, reads, and verifies a text file', async () => {
    const text = 'console.log("hello dsh")'
    const ref = await saveAnyFile(root, saveInput(text, 'text/javascript', 'hello.js'), LIMITS)
    expect(ref.mediaType).toBe('text/javascript')
    expect(ref.family).toBe('text')
    expect(ref.bytes).toBe(new TextEncoder().encode(text).byteLength)
    expect(ref.textChars).toBe(text.length)
    expect(ref.disposition).toBe('inline')
    expect(ref.name).toBe('hello.js')
    const stored = await readAnyFile(root, ref, LIMITS)
    expect(new TextDecoder().decode(stored.data)).toBe(text)
    expect(stored.text).toBe(text)
  })

  it('reports summary disposition for text above the threshold', async () => {
    const big = 'x'.repeat(LIMITS.inlineThreshold + 1)
    const ref = await saveAnyFile(root, saveInput(big, 'text/plain', 'big.txt'), LIMITS)
    expect(ref.disposition).toBe('summary')
    expect(ref.textChars).toBe(big.length)
  })

  it('reports reference disposition for binary payloads', async () => {
    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0xee])
    const ref = await saveAnyFile(
      root,
      { data: bytes, mediaType: 'application/octet-stream', name: 'blob' },
      LIMITS,
    )
    expect(ref.family).toBe('binary')
    expect(ref.textChars).toBe(0)
    expect(ref.disposition).toBe('reference')
  })

  it('strips local path information from the display name', async () => {
    const ref = await saveAnyFile(
      root,
      saveInput('x', 'text/plain', '/home/leaked/secret.txt'),
      LIMITS,
    )
    expect(ref.name).toBe('secret.txt')
  })

  it('re-reading a corrupted digest fails verification', async () => {
    const ref = await saveAnyFile(root, saveInput('payload', 'text/plain', 'a.txt'), LIMITS)
    // Tamper the stored object file to break the digest.
    const sha = String(ref.attachmentId).slice('sha256:'.length)
    const objectFile = join(root, 'objects', sha.slice(0, 2), sha)
    const buf = new Uint8Array(await readFile(objectFile))
    buf[0] = (buf[0] ?? 0) ^ 0xff
    await writeFile(objectFile, buf)
    await expect(readAnyFile(root, ref, LIMITS)).rejects.toMatchObject({ code: 'ATTACHMENT_CORRUPT' })
  })

  it('reading a missing object fails with ATTACHMENT_NOT_FOUND', async () => {
    const ref: AnyFileAttachmentRef = {
      attachmentId: AttachmentId('sha256:' + 'a'.repeat(64)),
      mediaType: 'text/plain',
      bytes: 4,
      family: 'text',
      textChars: 4,
      disposition: 'inline',
      name: 'missing.txt',
    }
    await expect(readAnyFile(root, ref, LIMITS)).rejects.toMatchObject({ code: 'ATTACHMENT_NOT_FOUND' })
  })
})

describe('attachment-anyfile store: inlineHeader', () => {
  it('renders a structured header for a small text file', () => {
    const ref: AnyFileAttachmentRef = {
      attachmentId: AttachmentId('sha256:' + '0'.repeat(64)),
      mediaType: 'text/javascript',
      bytes: 27,
      family: 'text',
      textChars: 27,
      disposition: 'inline',
      name: 'hello.js',
    }
    const header = inlineHeader(ref)
    expect(header).toContain('hello.js')
    expect(header).toContain('text/javascript')
    expect(header).toContain('family: text')
    expect(header).toContain('bytes: 27')
    expect(header).toContain('text-chars (extracted): 27')
    expect(header).toContain('disposition: inline')
  })
  it('uses (unnamed) when no name is present', () => {
    const ref: AnyFileAttachmentRef = {
      attachmentId: AttachmentId('sha256:' + '0'.repeat(64)),
      mediaType: 'application/octet-stream',
      bytes: 6,
      family: 'binary',
      textChars: 0,
      disposition: 'reference',
    }
    expect(inlineHeader(ref)).toContain('(unnamed)')
    expect(inlineHeader(ref)).toContain('disposition: reference')
  })
})

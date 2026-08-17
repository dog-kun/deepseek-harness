/**
 * Any-file attachment card: a pure React atom that renders one stored
 * any-file reference as a compact metadata card with a disposition badge.
 * The card is the M0 placeholder — it shows the file name, media type,
 * family, byte count, extracted text length, and the stable
 * inline/summary/reference disposition recorded at admission. Future
 * milestones wire this card into the composer's attachment rail and
 * the message history.
 * @module @deepseek-ai/dsh-client-ui-attachment-anyfile/client
 */

import type { FC } from 'react'
import { useCallback } from 'react'
import styles from './AttachmentCard.module.css'

/** Disposition badge shape: one stable code → one human label + CSS class. */
export interface AnyFileDispositionBadge {
  readonly code: 'inline' | 'summary' | 'reference'
  readonly label: string
}

/** Props for one attachment card. */
export interface AnyFileAttachmentCardProps {
  /** Display name; '(unnamed)' when absent. */
  name?: string
  /** Media type, lowercased. */
  mediaType: string
  /** Semantic family. */
  family: string
  /** Stored byte count. */
  bytes: number
  /** Extracted text character count (0 = no extractable text). */
  textChars: number
  /** Stable disposition recorded at admission. */
  disposition: 'inline' | 'summary' | 'reference'
  /** Optional remove handler; when absent the card is read-only. */
  onRemove?: () => void
}

/** Format bytes into a human-readable string. */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Resolve the badge label for one disposition code. */
function badgeOf(disposition: AnyFileAttachmentCardProps['disposition']): AnyFileDispositionBadge {
  switch (disposition) {
    case 'inline': return { code: 'inline', label: 'Inline' }
    case 'summary': return { code: 'summary', label: 'Summary' }
    case 'reference': return { code: 'reference', label: 'Reference' }
  }
}

/**
 * Render one any-file attachment as a compact metadata card.
 * @param props - file metadata + disposition + optional remove handler.
 */
export const AnyFileAttachmentCard: FC<AnyFileAttachmentCardProps> = (props) => {
  const { name, mediaType, family, bytes, textChars, disposition, onRemove } = props
  const badge = badgeOf(disposition)
  const handleRemove = useCallback(() => {
    onRemove?.()
  }, [onRemove])

  return (
    <div className={styles.card} role="article" aria-label={`attachment: ${name ?? 'unnamed'}`}>
      <div className={styles.header}>
        <span className={styles.icon} aria-hidden="true">📎</span>
        <span className={styles.name} title={name}>{name ?? '(unnamed)'}</span>
        {onRemove !== undefined && (
          <button
            type="button"
            className={styles.removeBtn}
            onClick={handleRemove}
            aria-label="Remove attachment"
          >
            ✕
          </button>
        )}
      </div>
      <dl className={styles.meta}>
        <div className={styles.metaRow}>
          <dt>type</dt>
          <dd>{mediaType}</dd>
        </div>
        <div className={styles.metaRow}>
          <dt>family</dt>
          <dd>{family}</dd>
        </div>
        <div className={styles.metaRow}>
          <dt>size</dt>
          <dd>{formatBytes(bytes)}</dd>
        </div>
        {textChars > 0 && (
          <div className={styles.metaRow}>
            <dt>text</dt>
            <dd>{textChars.toLocaleString()} chars</dd>
          </div>
        )}
      </dl>
      <span className={`${styles.badge} ${styles[`badge_${badge.code}`]}`}>{badge.label}</span>
    </div>
  )
}

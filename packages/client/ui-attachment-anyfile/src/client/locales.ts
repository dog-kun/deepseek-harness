/** Locale dictionaries for the any-file attachment card. @module @deepseek-ai/dsh-client-ui-attachment-anyfile/client/locales */

/** Locale namespace id. */
export const NS = 'attachment-anyfile' as const

/** Locale keys for the attachment card. */
export type AnyFileCardKey =
  | 'removeLabel'
  | 'unnamedLabel'
  | 'dispositionInline'
  | 'dispositionSummary'
  | 'dispositionReference'
  | 'metaType'
  | 'metaFamily'
  | 'metaSize'
  | 'metaText'

/** English dictionary. */
export const en: Readonly<Record<AnyFileCardKey, string>> = {
  removeLabel: 'Remove attachment',
  unnamedLabel: '(unnamed)',
  dispositionInline: 'Inline',
  dispositionSummary: 'Summary',
  dispositionReference: 'Reference',
  metaType: 'type',
  metaFamily: 'family',
  metaSize: 'size',
  metaText: 'text',
}

/** Chinese dictionary. */
export const zh: Readonly<Record<AnyFileCardKey, string>> = {
  removeLabel: '移除附件',
  unnamedLabel: '(未命名)',
  dispositionInline: '内联',
  dispositionSummary: '摘要',
  dispositionReference: '引用',
  metaType: '类型',
  metaFamily: '族',
  metaSize: '大小',
  metaText: '文本',
}

# `@deepseek-ai/dsh-client-ui-attachment-anyfile`

Any-file attachment card UI for the DeepSeek Harness web composer. This is the client half of the any-file attachment system: it renders one stored any-file reference as a compact metadata card with a disposition badge (`inline` / `summary` / `reference`), and reserves a placeholder seat in the composer's attachment area for the future drop overlay and file input.

**Zero-invasion**: this package does not modify `ContentBlockMap`, the LLM adapter, or the image-only `ui-attachment` atoms. The card is a pure React atom exported from the package root; the conversation layer consumes it when it decides to render an any-file attachment.

## What it ships (M0)

- **`AnyFileAttachmentCard`** — a pure React atom that displays file name, media type, family, byte count, extracted text length, and the stable disposition badge.
- **Locale namespace** `attachment-anyfile` with English and Chinese dictionaries.
- **Composer seat reservation** (placeholder — the full rail integration arrives in M1 alongside the host-side PDF/office extractors).

## Usage

```tsx
import { AnyFileAttachmentCard } from '@deepseek-ai/dsh-client-ui-attachment-anyfile'

<AnyFileAttachmentCard
  name="report.pdf"
  mediaType="application/pdf"
  family="pdf"
  bytes={102400}
  textChars={0}
  disposition="reference"
  onRemove={() => removeFile(id)}
/>
```

## License

MIT.

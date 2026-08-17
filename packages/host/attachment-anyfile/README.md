# `@deepseek-ai/dsh-host-attachment-anyfile`

Content-addressed **any-file** attachment storage for the DeepSeek Harness. This is the any-file counterpart to the image-only `@deepseek-ai/dsh-attachment-local`: it durably stores any binary (text, code, PDF, office, spark profiler exports, arbitrary blobs), extracts best-effort UTF-8 text, and records a stable `inline`/`summary`/`reference` disposition at admission so the conversation compaction layer can trust the reference without re-deriving.

It registers a new cordis service, `ctx.anyFileAttachments`, and is **zero-invasion** with respect to the existing image-only pipeline: it does not extend `ctx.attachments`, `ContentBlockMap`, the LLM adapter, or `ModelModalityMap`. The two attachment systems coexist and the application decides when to dispatch a file to one or the other.

## What it does

- **Content-addressed, owner-private storage** at `$DSH_HOME/attachments-anyfile/v1/objects/<xx>/<sha256>`, mirroring the durable atomic-link strategy from the image-only sibling.
- **Admission policy**: byte-per-file limit, per-message count limit, inline-character threshold.
- **Family classification** (`text`, `pdf`, `office-spreadsheet`, `office-word`, `spark`, `binary`) that routes each family to the right text-extraction pipeline.
- **M0 text family** is implemented: UTF-8 decode with replacement characters. PDF / office / spark extractors are stubbed for later milestones and return empty text so the disposition falls back to `reference` until they ship.
- **Stable disposition** recorded once at admission — identical inputs always yield the same `inline`/`summary`/`reference` decision, so a replayed checkpoint reads back the same ref.

## Storage layout

```
$DSH_HOME/
  attachments-anyfile/v1/
    objects/<xx>/<sha256>           # the immutable content-addressed bytes
    tmp/                            # atomic staging, cleaned on success/failure
```

## Configuration

The plugin is a `Service` subclass, configured via `@deepseek-ai/schemastery`:

| key                     | type       | default              | meaning                                      |
|-------------------------|------------|----------------------|----------------------------------------------|
| `dshHome`               | `string`   | (resolved)           | Manual harness home override                 |
| `maxFileBytes`          | `number`   | `20 * 1024 * 1024`   | Max bytes per single file                    |
| `maxFilesPerMessage`    | `number`   | `10`                 | Max any-file count one message may carry     |
| `maxInlineChars`        | `number`   | `12000`              | Inline parenthetical budget for the model     |
| `inlineThreshold`       | `number`   | `12000`              | Above this count the body falls back to summary |
| `textFamilyMediaTypes`  | `string[]` | (see source)         | Allow-list for text-family inline admission  |

## Milestones

See the package PRD (`dsh-anyfile-attachment-plugin-prd.zh.md`) for the full M0–M6 plan. M0 ships the skeleton + text family; PDF / office / spark / binary handling come in their own milestones.

## License

MIT.

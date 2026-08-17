# `@deepseek-ai/dsh-client-ui-attachment-anyfile`

DeepSeek Harness Web 编辑器的「任意文件」附件卡片 UI。这是任意文件附件系统的客户端半边：把一个已存储的任意文件引用渲染成一张紧凑的元数据卡片，带上处置徽章（`inline` / `summary` / `reference`），并在编辑器的附件区预留一个占位席位，供未来的拖放遮罩和文件输入使用。

**零侵入**：本包不修改 `ContentBlockMap`、LLM 适配器，也不动图片-only 的 `ui-attachment` 原子。卡片是一个纯 React 原子，从包根导出；对话层在决定渲染任意文件附件时消费它。

## M0 交付内容

- **`AnyFileAttachmentCard`** — 一个纯 React 原子，展示文件名、媒体类型、族、字节数、提取文本长度，以及稳定的处置徽章。
- **Locale 命名空间** `attachment-anyfile`，带英文和中文字典。
- **编辑器席位预留**（占位——完整的附件栏集成在 M1 随 host 端 PDF/office 提取器一起落地）。

## 用法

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

## 许可证

MIT。

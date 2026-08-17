# `@deepseek-ai/dsh-host-attachment-anyfile`

DeepSeek Harness 的内容寻址「任意文件」附件存储。这是图片-only 的 `@deepseek-ai/dsh-attachment-local` 的「任意文件」对位实现：耐久存储任意二进制（文本、代码、PDF、办公文档、spark 导出、任意 blob），尽力提取 UTF-8 文本，并在准入阶段一次性记录一个稳定的 `inline`/`summary`/`reference` 处置，让对话压缩层可以信任引用而无需重新推导。

它注册一个新的 cordis 服务 `ctx.anyFileAttachments`，对现有图片流水线**零侵入**：既不扩展 `ctx.attachments`、`ContentBlockMap`、LLM 适配器，也不动 `ModelModalityMap`。两套附件系统共存，由应用决定何时把一个文件派给其中之一。

## 它做什么

- **内容寻址、所有者私有的存储**，落在 `$DSH_HOME/attachments-anyfile/v1/objects/<xx>/<sha256>`，沿用图片-only 兄弟的可耐久原子 link 策略。
- **准入策略**：单文件字节上限、单消息文件数上限、inline 字符阈值。
- **家族分类**（`text`、`pdf`、`office-spreadsheet`、`office-word`、`spark`、`binary`），把每个家族路由到正确的文本提取流水线。
- **M0 的 text 家族**已实现：带替换字符的 UTF-8 解码。PDF / office / spark 的提取器为后续里程碑预留空位，先返回空文本使处置回退到 `reference`，待各自落地后再填进来。
- **稳定的处置**在准入阶段一次性记录——相同输入永远得到相同的 `inline`/`summary`/`reference` 决策，重放的 checkpoint 会读回同一个 ref。

## 存储布局

```
$DSH_HOME/
  attachments-anyfile/v1/
    objects/<xx>/<sha256>           # 不可变的内容寻址字节
    tmp/                            # 原子暂存，成功/失败都会清理
```

## 配置

本插件是一个 `Service` 子类，通过 `@deepseek-ai/schemastery` 配置：

| 键                      | 类型       | 默认值              | 含义                                          |
|-------------------------|------------|---------------------|----------------------------------------------|
| `dshHome`               | `string`   | (解析得到)           | 手动覆盖 harness home                          |
| `maxFileBytes`          | `number`   | `20 * 1024 * 1024`  | 单文件最大字节数                                 |
| `maxFilesPerMessage`    | `number`   | `10`                | 一条消息最多携带的任意文件数                       |
| `maxInlineChars`        | `number`   | `12000`             | inline 注入给模型看的括号预算                     |
| `inlineThreshold`       | `number`   | `12000`             | 超过这个字符数后正文回退到 summary                |
| `textFamilyMediaTypes`  | `string[]` | (见源码)             | text 家族准入白名单                              |

## 里程碑

完整 M0–M6 计划见插件 PRD（`dsh-anyfile-attachment-plugin-prd.zh.md`）。M0 先交付骨架 + text 家族；PDF / office / spark / binary 在各自里程碑里补完。

## 许可证

MIT。

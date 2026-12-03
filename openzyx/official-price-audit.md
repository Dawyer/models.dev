# 第三阶段公开定价核对记录

数据基线：`ec1d55a42986f147ac500636c6ab921d1391db89`。核对日期：2026-12-03 UTC。

- [DeepSeek 官方 Markdown](https://api-docs.deepseek.com/quick_start/pricing.md)，SHA-256 `d4b1ee6901fac9285311cd23ad70626eaddbfc84b51aaf181a3659c35a8e44f6`。现有解析器成功读取两个在用模型，输入、输出和缓存命中基础价均与目录一致。另有两个弃用别名匹配，仍保持弃用状态。基础价为谷时价，展示或计算时应保留峰时条件。
- [Anthropic 官方价格页](https://platform.claude.com/docs/en/about-claude/pricing)，以 Markdown 获取，SHA-256 `8da6d0ec05a9edc167797b6f81cfdd220e07609aaeb41c341a40772f09a5a3d8`。目录 16 条中，14 条可按展示名直接匹配且输入、输出和缓存命中基础价一致。未直接匹配的两个 ID 是 `claude-haiku-4-5` 与已弃用的 `claude-opus-4-5`，需用官方模型 ID 和别名关系核对。缓存写入时长、上下文分档、区域与批处理条件需独立核对。
- [OpenAI 官方价格](https://developers.openai.com/api/docs/pricing)与 [Gemini 官方价格](https://aistudio.google.com/docs/pricing)是后续解析来源。当前尚未实现这两家的独立价格采集。
- 此记录只证明公开文档可获取、现有两个解析器能提取基础价格。正式采集需要带凭据的 Models API，尚无实跑证据。全库核验状态保持不变。

## OpenAI 与 Gemini 的只读比对

运行 `node openzyx/audit-official-prices.mjs artifacts/openzyx/catalog.json`，脚本直接获取上述官方 Markdown，可附两份本地 Markdown 重放。报告保留来源和 SHA-256，逐模型列出参与比较的字段与需审核的原始单元格。空文档会以错误退出，整个过程只读。

- OpenAI：28 条非弃用记录中，17 条在可解析字段上与目录一致，11 条待人工核对。比对 SHA-256 为 `ce428a9782c1cfb18aa269b49e918199863fb4d398687b49854666b33beac903`。
- Gemini：19 条非弃用记录中，7 条在可解析字段上与目录一致，12 条待人工核对。比对 SHA-256 为 `7b94a677b643ebbbf7a6ffcb31dfe7b4da5561034e3bb54c4fead6e1c8a8037a`。

现阶段只比较明确的标准美元文本单价。缓存附注、上下文分档、时效、计费模式与别名有待逐条核对。

## DeepSeek 与 Anthropic 条件复核

运行 `bun openzyx/audit-deepseek-anthropic.ts artifacts/openzyx/catalog.json deepseek.md anthropic.md` 重放官方 Markdown。20 条记录通过所列字段比对。

- DeepSeek 的两条主要记录和两条弃用别名通过基础价格与峰时规则比对。峰时为工作日 UTC 01:00–04:00 和 06:00–10:00，中国法定节假日除外，价格乘数为 2。
- Anthropic 的 16 条记录通过输入、输出、缓存命中、5 分钟缓存写入及官方表中列出的上下文分档比对。两个 `(latest)` 条目按展示名归一后匹配对应报价行。此处仅证明价格一致，别名重定向仍需通过 Models API 确认。
- Anthropic 的 1 小时缓存写入、区域与批处理条件需要单独核对。

Anthropic 补充复核已完成：16 条记录的 1 小时缓存写入与官方价格表一致，包括 Haiku 5.5 的上下文分档。另以官方 Batch 价格表独立比对 16 条记录及分档，均为标准输入和输出价的 0.5 倍。US-only 地区乘数为 1.1，目录中的 Claude 4.5 条目没有该乘数，与官方适用范围一致。以上结论限于公开报价；Models API 的别名和账户可用性仍待实跑。

## Gemini 分档与生效日期补充核对

同一只读脚本已比对 Gemini 3.1 Pro Preview 的 20 万 token 分档，以及 Gemini 3.6 Flash、3.8 Flash、Robotics ER 2 Preview 在 2027-01-01 生效的文本价格。四条记录的标准输入、输出、缓存读取和缓存存储字段在这些条件下均匹配。将测试目录中的 3.8 Flash 乘数从 2 改为 3 后，脚本正确报告差异。Gemini 现有 7 条匹配可解析单价、4 条匹配上述条件、8 条待人工审核。OpenAI 仍有 11 条待审核。

## OpenAI 按产品分组的标准价

比对脚本现读取专用模型的 Standard 表，将短上下文与长上下文报价分别对照，并检查表中明确列出的 30 分钟与 12 小时缓存写入。发现 GPT-6 Cyber 长上下文覆盖项没有记录该表的两档缓存写入价，已按官方表修正。比较仍保留未能从这些表直接匹配的记录为待审，且不推断促销结束后的价格。来源为 [OpenAI API Pricing](https://developers.openai.com/api/docs/pricing)。

OpenAI 音频与审核类别补核：GPT Audio 1.5 的文本输入/输出价和音频输入/输出价均与官方表一致；Omni Moderation 的零价与官方免费说明一致。OpenAI 28 条记录现有 27 条在可解析字段上匹配，剩余 `gpt-5.6` 的账户别名指向需确认。Gemini 的 8 条待审保持原状态。正式 Models API 验证尚未运行，凭据输入超时。

## 官方文档可确认的别名与共享报价

- [GPT-5.6 Sol 模型文档](https://developers.openai.com/api/docs/models/gpt-5.6-sol)明确说明 `gpt-5.6` 指向 `gpt-5.6-sol`。比较目录中这两个条目的完整 `cost` 对象，结果一致。此核对确认官方文档中的指向与目录价格，未验证账户访问权限。
- [Gemini API 定价](https://aistudio.google.com/docs/pricing#gemini-3.1-pro-preview)将 `gemini-3.1-pro-preview-customtools` 与主模型列在同一节的报价下。脚本现读取该节列出的模型 ID，customtools 通过 20 万 token 分档和缓存核对。
- Gemini 的剩余 7 条待审包括 3 条动态 `latest` 别名、2 条 Deep Research 代理、2 条 Gemma 免费层模型。这些分别涉及动态指向、代理的单独计费和免费层具体型号范围，不能由标准文本报价表自动判定。

## 无 Key 采集验证

按确认后的范围，公开价格验收改用 `audit-public-pricing.sh`。同一目录基线已通过两次真实的四厂商公开文档采集和比对，两次来源哈希一致。手动 GitHub 工作流已改为只读报告流程，尚待托管运行验证。早前 Models API 凭据超时的记录仅保留为历史，不构成公开价格验收的阻塞。

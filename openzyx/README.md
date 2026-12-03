# OpenZYX 价格数据仓库

本 Fork 用于独立维护数据，不依赖 models.dev 在线接口或其他聚合项目的数据服务。本目录定义交付给 OpenZYX 的范围；网站接入和生产部署另行实施。

## 本地使用

需要 Bun 1.4.4。在仓库根目录执行：

```bash
bun install --frozen-lockfile
bun validate > /tmp/models-dev-validation.json
bun run openzyx:test
bun run openzyx:export
```

导出文件在 `artifacts/openzyx/`，不提交 Git：

- `catalog.json`：配置中的文本聊天模型，保留原 v2 的完整成本对象、覆盖规则和乘数，不把未知价补为 0。
- `manifest.json`：来源提交、工作区是否有未提交修改、导出时间、文件哈希、字节数和各供应商数量。

`openzyx/config.json` 当前选取 OpenAI、Anthropic、Google、DeepSeek 的 chat 模型，包括仓库保留的历史条目。模型存在不代表仍在售，请保留 status 等信息并在网站适配阶段制定展示规则。

导出只证明能够读取本地数据，不证明官方价格正确。所有报价统一标记 `verification.status = unverified`、`verifiedAt = null`。导出时间不等于核验时间。后续会在逐报价来源核验完成后设计独立溯源记录；不能手动改一个全局状态就宣布全量已核验。

这是数据交接格式，**不是现有 OpenZYX `/data/pricing.json` 的直接替代品**。后续适配层需要正确处理缓存 TTL、上下文分档、峰谷时间、地区、服务档位和单位。配置暂时只允许文本聊天范围。

## GitHub 校验和产物

两份新工作流随本提交提供。上传需要 `workflow` 写入权限，运行结果以 Actions 的真实记录为准；不要把本地测试通过当成托管 CI 已运行。阶段 1 只运行数据检查，不触发官方采集。后续阶段必须等用户明确确认 OK。

`OpenZYX data checks` 工作流在 dev push、指向 dev 的 PR 和手动运行时执行：安装固定依赖、全库校验、相关测试和导出，然后上传保留 14 天的 artifact。

artifact 不是永久存储或公开网站接口。未来网站可以 checkout 已审核的数据 SHA 后本地导出，避免依赖临时 artifact 链接。只有干净工作区的构建产物适合作为发布候选。

原作者的工作流保留其仓库限制，不使用原作者 AWS、Cloudflare、域名或 SDK 发布配置。新流程无需 Cloudflare 凭据，也不部署任何网站。

## 手动官方采集

在仓库 Actions 选择 `OpenZYX official sync (manual)`，从 dev 运行。

1. 在仓库 Actions Secrets 配置所选厂商的 `DEEPSEEK_API_KEY` 或 `ANTHROPIC_API_KEY`，无需同时配置两家。
2. 选择 provider，首次保持 `create_pr = false`：只 dry-run，查看报告，不写仓库数据。
3. 对照官方价格和计价条件核验后，可再次运行并选择 `create_pr = true`。校验和测试通过后，生成 `automation/openzyx-<provider>` 分支的更新 PR。
4. 审核 PR 对应的来源任务和官方条件，人工合并。不会自动合并、不会部署 OpenZYX、不会标记为已核验。

机器人分支仅供同步流程维护，不在该分支手工编辑。机器人创建 PR 需要仓库允许 Actions 创建 PR；若该设置关闭，生成 PR 会失败，代码和导出流程仍需据实判断。使用 GITHUB_TOKEN 创建的 PR 不一定触发新的 PR 检查，来源任务已执行数据校验和相关测试；合并前检查真实证据。

目前只开放 DeepSeek 和 Anthropic，因为已有官方价格解析器。OpenAI/Google 当前同步逻辑主要更新目录/限制，价格解析属于后续任务。**不提供虚假的四家价格全自动更新保证。**

本次不配置 cron。完成真实来源核验、两次手动运行和异常演练后，再按计划启用每 6 小时定时检查。GitHub 定时调度不保证准点，Fork 也可能默认禁用工作流。

## 来源、恢复与维护

- 数据更新走 PR；保留手写字段的维护边界。新增模型不能猜测发布日或计价事实。
- 采集异常、缺字段、数量异常时不合并候选更新，已审核 dev 保留原数据。
- 需要恢复时选择旧数据提交导出，结合网站代码版本重新构建，不只回退一个 JSON。生产恢复在网站项目中实施。
- 不自动 Sync fork 覆盖自己的数据；上游代码按需审核合入，保留 MIT 许可。
- 完整实施与验收顺序见 [PLAN.md](PLAN.md)。维护 skill 随仓库保存在 `.agents/skills/openzyx-pricing-maintenance/`。

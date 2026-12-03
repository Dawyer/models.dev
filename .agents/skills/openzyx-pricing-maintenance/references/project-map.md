# 项目入口与维护约定

基于 2026-12-03 的检查，执行时核对实际代码。

## OpenZYX

- OpenZYX 网站仓库位于 `https://github.com/Dawyer/openzyx`（Private），正式发布分支为 `master`，本地工作区位于 `/root/t3test`，部署在 Cloudflare Worker `openzyx`（`openzyx.com` / `www.openzyx.com`）。
- 网站工作流入口：`.github/workflows/ci.yml`（`pull_request -> master`、`workflow_dispatch` 与 `workflow_call` 复用检查：`npm ci`、`npm run build:seo`、`node scripts/verify-site.mjs`、`wrangler deploy --dry-run`，无生产 Secrets）与 `.github/workflows/deploy.yml`（`push -> master` 与 `workflow_dispatch`，先经 `ci.yml` 检查并固定 `openzyx-public-dist-<sha>` 产物再部署到 `openzyx`）。
- 维护前确认本地/GitHub 源码与线上部署版本的对应关系；数据仓库仍独立用 Actions 采集，不能把数据仓库更新视作网站已自动更新，也不能将未核验的价格更新自动并入网站发布。
- `wrangler.jsonc`：Worker openzyx、入口 `src/index.js`、静态资源 `public/`，含 openzyx.com/www.openzyx.com 的生产路由，不能复用到预览部署。
- `scripts/sync-pricing.mjs`：读取 models.dev、LiteLLM、BenchGecko，并有手写补充报价。独立更新要逐项处置，不只修改一个 URL。
- `public/data/pricing.json`：字段 updatedAt、sources、modelFamilyCount、providerCount、channelCounts、models。报价有 id/name/provider/pid/channel/tier/input/output/cache/context。
- `public/app.js`：首页价格功能；`public/subpage.js`：独立页筛选、排序和订阅计算器。两处都需检查。
- `scripts/subpages.mjs`、`scripts/build-seo.mjs`：生成 `/pricing/`、`/zh/pricing/` 初始 HTML，不能只更新 JSON。
- `public/data/plans.json`：订阅套餐，和 API 单价分开。
- 创建时发现的待核验风险：未知缓存价填 0；订阅使用填零单价；名称合并可能损失计价条件。这些不是已修复项。
- `npm run sync:pricing` 写数据，`npm run build:seo` 重建页面，`npm run deploy` 发布；不是只读命令。

## Dawyer/models.dev

- OpenZYX 数据基础入口：`openzyx/README.md` 和 `openzyx/PLAN.md`；`openzyx/config.json` 定义首批导出范围，`bun run openzyx:export` 导出 v2 目录和 manifest 到忽略的 artifacts/openzyx/。这是交接格式，不能直接覆盖网站 pricing.json。
- `OpenZYX data checks` 和 `OpenZYX official sync (manual)` 是本 Fork 的新流程，执行状态以真实 Actions 记录为准。采集默认 dry-run，只支持已有官方价格解析的 DeepSeek/Anthropic；无 cron、无自动合并、无网站部署。导出 manifest 一律标记未核验。
- `models/<lab>/`：模型公共资料；`providers/<provider>/models/`：报价和服务规则；`labs/`：厂商资料。
- `packages/core/src/schema-v2.ts`：严格 TOML 格式，不可随意添加溯源字段；必要时采用独立元数据或经过校验的扩展。
- `packages/core/src/generate*.ts`：本地数据生成；`packages/web/script/build.ts`：静态网页和 JSON；`packages/function/src/worker.ts`：接口路由与静态资源。
- `packages/core/src/sync/providers/`：逐厂商采集；`packages/core/src/sync/index.ts`：共享校验和写入。
- DeepSeek：官方模型 API + 官方 Markdown 价格，部分规则仍手写，新模型需补资料。
- Anthropic：官方模型 API + 定价页，新模型依赖本地公共资料。
- OpenAI 创建时只读列表并保留已有价格；Google 保留 existing.cost。不能认定价格采集完成。
- `bun models:sync <provider> --dry-run --no-issues` 预览；移除 dry-run 会写 TOML，执行时检查实际选项。
- `bun validate` 校验数据；相关 `packages/core/test/*sync*` 验证解析；`bun run v1:check <基线>` 正常价格变动也可能退出 1。
- 原 workflows 限定 anomalyco/models.dev，依赖作者 AWS、专用 Runner、App；Fork 不能原样启用。初期不用 SDK 发布、AI issue fixer 和自动合并。
- `sst.config.ts` 绑定原域名和分析/日志服务；只用数据无需部署上游网站。

## 计划约定：实施后才可验收为存在

- 已审核分支供网站构建使用；一次发布固定一个数据 SHA。
- 导出格式保留币种、单位、条件、来源；区分 fetchedAt、verifiedAt、publishedAt。
- 网站和数据版本一起记录、一起恢复。采集失败保留旧数据，原第三方聚合源不作隐形回退。
- 初期拟定每 6 小时采集，网站每小时检查更新；过时提示拟定 24 小时，以实施后的实际配置为准。
- Git 保留人工修正和历史；源码修复可以按需从上游审核合入，不自动覆盖自己的核验记录。

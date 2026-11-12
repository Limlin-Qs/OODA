# AGENTS.md — sharework_project

本文档约束在本仓库工作的 AI 代理与人类协作者。它记录工程事实、架构边界和工作规则；产品需求以 [PRD](docs/PRD.md) 为准，任务与验收状态以 [TASKS.md](TASKS.md) 为准，架构决策以 [docs/adr/](docs/adr/README.md) 为准。文档与代码冲突时按 §3 处理。

> 最近核对：2026-11-12。lint、build、38 项单测、37 项真实 PostgreSQL 集成测试、3 项 Playwright E2E 全部复跑通过（含 P1-013 成员管理覆盖）。P1-013 完成应用内成员管理、管理员引导（`BOOTSTRAP_ADMIN_SUBJECTS`）、E2E 端口约定修复与前端 UI 简化重构，详见 TASKS.md。

## 1. 当前事实（以代码为准）

| 维度 | 仓库现状 |
| --- | --- |
| 产品 | 创新工作室物资共享系统 Phase 1 MVP：设备台账、成员与角色、借出/归还、预约与冲突拒绝、逾期站内提醒、只追加审计，含成员与管理员 Web 界面 |
| 阶段 | MVP 功能已实现并通过自动化验证；P1-011 系统验收与 P1-012 前端交互改进处于 `REVIEW`（人工验收、生产配置未完成）。判定为 **MVP 完成、发布验收中**：不是原型，也不是已上线运行的生产系统 |
| 规划规模 | 设备 50–300 件、用户 20–100 人。这是 PRD 规划范围，不是实测流量、容量承诺或 SLA |
| 前端 | React 19 + TypeScript + Vite 8，`src/` 含设备目录/详情、成员记录、管理员工作台和 `src/api.ts` 真实 API 客户端；无路由库、无状态管理库 |
| 服务端 | Fastify 5 + TypeScript 模块化单体（`server/src/`：app、auth、domain、devices、borrows、reservations、audit、notifications）；`/healthz`；进程内逾期提醒 worker（60 秒周期，`FOR UPDATE SKIP LOCKED` 认领） |
| 数据 | PostgreSQL + `server/migrations/` 版本化 SQL（0000–0007）：外键、CHECK、唯一索引、预约区间 GiST 排斥约束、审计只追加触发器、幂等键表；`npm run migrate` 使用版本表 + advisory lock，可重复执行 |
| 身份 | 组织 OIDC（jose，授权码流程 + 登录状态表）+ HttpOnly 会话（不透明令牌，仅存 SHA-256 哈希，`SameSite=Lax`，生产加 `Secure`）；角色仅 `admin`/`member`；授权全部在服务端 |
| 测试 | Vitest 单测 38 项（含前端 ui-rules 17 项、manage_member 权限规则）、真实 PostgreSQL 集成测试 37 项（含成员管理/管理员引导 11 项）、Playwright E2E 3 项（含管理员成员管理流程）——2026-11-12 全部复跑通过 |
| 构建 | `npm run build` = `tsc -b && vite build`；`npm run build:server`；`npm run lint` = `eslint .`（2026-10-13 通过） |
| 交付 | `ops/Dockerfile`、`ops/backup.sh`、`ops/restore.sh`、`ops/recovery-rehearsal.sh`、`docs/operations/release-recovery.md`；`.env.example` 无秘密；无 CI/CD |
| Git | 已初始化（master）；提交由用户主导，代理不得自行提交、推送或改写历史 |

`dist/`、`server-dist/`、`test-results/`、`.test-postgres*`、`backups/` 均为可重建或本地产物，已被 `.gitignore` 排除。

## 2. 阶段判定与架构复杂度

**阶段判定**：MVP 完成、发布验收中。理由：首版闭环（登记 → 查询可用性 → 借出/预约 → 归还/取消 → 超期提醒 → 审计）有可执行代码和可复现的自动化证据（单测 + 真实数据库集成测试），但人工发布门槛验收和生产环境配置尚未完成，系统未对外服务。

**复杂度基线**：模块化单体 + 单一 PostgreSQL + 单一事务边界 + 进程内 worker + 静态前端 + 反向代理。这与规划规模（百级用户、百级设备）、单工作室、小团队维护成本相称。

当前阶段明确不采用：微服务拆分、跨服务分布式事务、消息队列/事件总线、事件溯源主存储、多租户、Kubernetes 与自动扩缩容、BFF/GraphQL、原生移动端。

**升级原则：先测量后升级。** 当前没有任何运行流量、并发或容量基线，禁止编造“QPS 超过 X 就拆分”“数据超过 Y 就分库”式数字阈值。复杂度升级必须同时满足：(1) 有真实运行数据、监控指标或明确业务承诺作为依据；(2) 形成新 ADR 并经用户确认；(3) 相关 ADR 的“重新评估条件”已被触发。定性触发条件见各 ADR 末节，不在本文件重复罗列。

## 3. 依据与冲突处理

判断“现在是什么”和“允许做什么”的顺序：

1. 可执行代码、配置和锁文件决定当前实现事实。
2. `Accepted` ADR 决定已采纳且长期有效的架构方向。
3. `docs/PRD.md` 中标为“已确认”的内容决定产品范围和业务约束。
4. `Proposed` ADR、建议和开放问题仅供评审，不构成实现授权。

文档与代码冲突时，以代码判断“已实现”，并修正文档；需求与实现冲突时，不静默改变需求，先报告差距。

描述任何能力时必须区分三档，不得混用：

- **已实现事实**：有对应代码，且自动验证可复现。
- **已接受未实现**：用户已确认的方向或决策（Accepted ADR、PRD 已确认），但尚无对应代码或尚缺部署配置。
- **待确认建议**：Proposed 记录或文档中的开放问题，实现前必须先获用户确认。

禁止把预留能力、占位接口、mock 或测试替身写成已实现能力。测试曾通过属于历史证据，记录时必须注明日期；当前不可复现的能力不得写成现状。

## 4. 当前阶段的工作边界

- 主线是 P1-011 发布验收与 P1-012 前端交互改进验收（见 TASKS.md）。未经用户确认不实现 Phase 2/3 功能，不扩大首版范围（不含资质准入、耗材、折旧/结算、多租户、原生 App）。
- 未经明确指示，不初始化、提交、推送或改写 Git 历史。
- 运行时依赖现状已锁定为 fastify、jose、pg、react、react-dom。新增运行时依赖必须说明理由并更新锁文件；凡跨模块、影响安全/数据正确性或难以替换的选型（含引入 ORM、消息队列、文件存储、通知渠道、状态管理库、路由库），先写 ADR 并经用户确认。局部、可轻易替换的工具依赖不必立 ADR。
- 小范围实现细节、样式、普通重构不写 ADR；ADR 规则见 [docs/adr/README.md](docs/adr/README.md)。
- 发现测试失败、文档失实或红线被破坏时先报告，不在无关任务里顺带改写业务行为。

## 5. 核心业务规则（实现必须保持的红线）

以下均为已实现事实，改动必须保持不变量并补回归测试：

- **物理资产唯一**：每台设备有稳定系统 ID 和服务端生成的全局唯一资产编号（`EQ-…`，数据库 UNIQUE）。序列号非必填，填写时全系统唯一（部分唯一索引）；无序列号设备可正常登记。
- **占用互斥**：同一设备的有效借用与有效预约在半开区间 `[start, end)` 上不得重叠，相邻区间不冲突。保护机制：`borrow_records` 每设备至多一条 active（唯一索引）；`reservations` 用 GiST 排斥约束拒绝重叠 active 预约；借用与预约的跨表冲突以设备行锁（`SELECT … FOR UPDATE`）在事务内串行化。并发双借必须被拒绝——集成测试已覆盖，禁止用“先查后写”替换该模式。
- **责任人可追溯**：有效借用、预约和每次状态变更关联有效成员；操作者来自服务端会话，不信任客户端自报的用户 ID；管理员代办必须提供原因，并同时记录操作者与业务责任人。
- **合法状态转换**：设备 `available → maintenance | lost | archived`、`maintenance → available | archived`、`lost → archived`、`archived` 为终态；借用仅 `active → returned`；预约 `active → cancelled | completed`。禁止覆盖旧记录模拟转换。注意：`completed` 转换已在状态机和约束中定义，但当前代码没有触发入口（无自动/手动“完成预约”命令），不得声称该能力已实现。
- **审计随业务提交**：成功领域写入与审计写入同事务；`audit_entries` 由数据库触发器阻止 UPDATE/DELETE；被拒绝的尝试记录 `denied` 结果。
- **引用完整性**：借用、预约、审计均有外键；没有删除成员/设备的 API，被引用实体不得硬删除。
- **时间可信**：业务时间以数据库 `CURRENT_TIMESTAMP`（TIMESTAMPTZ）为准，不用浏览器或应用层时间判定占用与超期；业务时区 `Asia/Shanghai`，预约精确到分钟。
- **幂等**：命令幂等键作用域为 `(actor_member_id, operation, idempotency_key)` 并校验 `request_hash`；相同键不同内容返回 `idempotency_conflict`；重放返回原结果（新建返回 200，首次返回 201）。

## 6. 身份、角色与所有权

角色仅管理员（`admin`）和普通成员（`member`）；身份来自组织 OIDC，服务端维护成员映射、角色和停用状态。

| 能力 | 管理员 | 普通成员 |
| --- | --- | --- |
| 查看设备 | 允许 | 允许；必须登录 |
| 维护设备台账 | 允许 | 禁止 |
| 发起借用/预约 | 允许或代办，代办必须有原因 | 仅代表本人 |
| 查看借用/预约 | 全局，限业务需要 | 仅本人；公共占用信息只见状态和时段 |
| 归还 | 可处理 | 可确认本人记录 |
| 查看审计与成员列表 | 允许，仍受最小权限约束 | 禁止 |

实施约束：

- 鉴权与授权必须在服务端执行，前端隐藏按钮不构成权限控制；默认拒绝未明确允许的操作。
- 管理员也不能绕过状态机、审计和数据完整性约束。
- 已实现事实：OIDC 登录自动建档成员（默认 `member`/`active`）、会话校验、`assertActiveMember`/`assertAdmin` 检查、停用成员拒绝新操作（`inactive_member`）。
- 已实现事实（2026-11-12 集成测试 + E2E 复跑通过）：应用内成员管理——管理员可通过 `PATCH /api/admin/members/:id` 授予/取消角色、停用/启用成员，原因必填、禁止操作自己、保留至少一名启用管理员，变更与审计同事务；管理员引导通过环境变量 `BOOTSTRAP_ADMIN_SUBJECTS`（OIDC subject 列表）实现，命中身份在登录时提升为管理员并写入 `member.bootstrap_admin` 审计，不降级已离开列表的管理员。

## 7. 数据可见性、隐私与配置边界

- **私有数据**：联系方式、OIDC subject、会话令牌/哈希、登录状态、审计中的个人关联。仅用于成员识别、借还协作和提醒；列表、日志、导出与审计快照中只保留必要信息。
- **共享数据**：设备目录、设备状态、占用时段、本人借用/预约/提醒记录。普通成员视图不得暴露他人联系方式。
- **平台配置**：`DATABASE_URL`、`OIDC_*`、`HOST`/`PORT`/`NODE_ENV` 等经环境变量注入（结构见 `.env.example`）。
- 浏览器持久化不得保存会话密钥或权威借用状态。任何 `VITE_*` 值都会进入前端产物，必须视为公开配置，不能存放密钥。
- 真实密码、令牌、连接串、私钥和第三方凭据不得写入源码、文档、示例、日志或前端环境变量。发现疑似密钥时停止传播并提示轮换。
- `.gitignore` 覆盖 `.env*` 并允许 `.env.example`；不得创建或提交真实环境文件。
- 个人信息保留、匿名化与法定删除策略尚未确认；确认前不得写入删除或改写审计历史的迁移。

## 8. 安全、密钥与日志

- 全链路 HTTPS 由部署环境的反向代理终止；生产环境 cookie 带 `Secure`（`NODE_ENV=production`），会话始终 `HttpOnly` + `SameSite=Lax`。
- 日志默认脱敏：不输出连接串、会话令牌、密码、OIDC code 或联系方式明文（ADR-0008）。
- 会话密钥只有哈希落库；注销即吊销会话。
- 高风险管理操作（代办、状态异常转换）必须记录操作者、原因和结果。
- 本仓库不实现本地密码登录；密码哈希、重置和防暴力破解要求不适用，除非未来另行确认。

## 9. 一致性、事务、幂等与审计（ADR-0003 已落地）

- 一个业务命令 = 一个事务：身份/权限校验、前置状态校验、业务写入、审计写入、幂等结果写入同成同败（`withTransaction`）。任一步失败整体回滚，不得留下“成功”审计。
- 并发不变量必须落在持久化层（唯一/排斥约束、行锁、条件写入）；应用层预查询只改善体验，不是正确性保证。
- 外部通知不得与数据库事务伪装成原子操作：逾期提醒意图与借用事实同事务持久化（`(borrow_id, stage)` 去重），实际“发送”（站内写入）由事务外 worker 认领执行，失败保留 `attempts`/`next_attempt_at` 可重试；发送失败不回滚借还事实。
- 幂等键当前无 TTL/清理策略（永久保留）——这是已知实现现状，清理策略属待确认问题。

## 10. AI、外部服务与第三方依赖边界

- AI 代理与人类协作者遵守同一份 AGENTS.md；AI 生成的代码与人类代码同标准：通过 lint/build/测试、保持领域红线、不虚构验证证据或覆盖率。
- 不得把仓库内容（源码、配置、真实数据、个人信息）发送到外部 AI 服务、分析服务或第三方 API；需要外部协作时先征得用户同意并脱敏。
- 产品本身不引入 AI 能力（推荐、自动审批、智能检索等）；这些属于未确认范围，不得顺手实现。
- 外部集成现状：仅组织 OIDC；通知仅站内渠道。Phase 2 涉及的密码库/网盘/日历引用、任何外部通知渠道（邮件、IM）均为待确认项，必须先明确权限、凭据、失败语义和撤销方式并经用户确认（ADR-0007 复核条件）。
- 测试中外部依赖一律使用测试替身；不使用真实凭据、真实收件人或生产数据。

## 11. 测试、迁移、部署与交付

**测试分层与门槛**（提交前至少运行 `npm run lint`、`npm run build`、`npm test` 和与改动匹配的集成/E2E）：

- 单测 `npm test`：状态机、区间边界、超期判定、权限、会话，以及前端展示规则（占用徽标、时间校验、占用时间轴、错误码文案，`src/ui-rules.ts`）——纯内存，不依赖数据库。
- 集成 `TEST_DATABASE_URL=<隔离库连接串> npm run test:integration`：必须连接真实 PostgreSQL（本机可用 `.test-postgres` 本地集群 + 独立库），覆盖事务回滚、并发争用、唯一/引用约束、幂等重放、审计不可变、提醒去重/重试、越权拒绝。并发测试禁止用内存替身。
- E2E `TEST_DATABASE_URL=<隔离库连接串> npm run test:e2e`：借出—归还、预约、管理员生命周期的真实 UI 流程。
- **端口约定（2026-11-03 统一，2026-11-12 复跑通过）**：本地开发 vite dev 4116 → API 4016；E2E 为 vite preview 5273（`preview.proxy` 转发）→ API 3101；`playwright.config.ts` baseURL 5273；E2E spec cookie 域 5273。不用 vite 默认的 5173（会与本机其他项目 dev server 撞端口）；`e2e/run.mjs` 会校验 preview 代理的 `/healthz` 确为本项目 API，并在 preview 提前退出时立即报错。覆盖开关：`SHAREWORK_DEV_API_ORIGIN` / `SHAREWORK_E2E_API_ORIGIN`。集成测试串行执行（`vitest.integration.config.ts` singleFork），避免跨文件并发写入污染全局不变量（如“最后一名启用管理员”）。
- 修复缺陷时补回归测试；涉及业务规则的变更没有测试不视为完成。不虚构覆盖率数字。

**迁移纪律**：

- schema 变更只经 `server/migrations/` 版本化 SQL + `npm run migrate`（版本表 `_sharework_schema_migrations` + `pg_advisory_xact_lock` 防并发重复执行）；禁止手工修改共享环境数据库；已应用的迁移文件不修改，修正用新增迁移。
- 每次迁移说明兼容窗口、数据回填、失败处置和恢复办法；不承诺所有迁移可向下回滚；不可逆变更用扩展—迁移—收缩或经验证的前向修复，破坏性步骤前确认备份可恢复。
- 不得通过迁移删除或改写审计历史。

**部署与恢复**：

- 发布顺序、备份（custom dump + `pg_restore --list` 校验）、恢复（显式 `CONFIRM_RESTORE=YES`）、恢复演练见 [docs/operations/release-recovery.md](docs/operations/release-recovery.md) 与 ADR-0008。
- 生产 HTTPS 反向代理、OIDC 提供方配置、独立备份存储和责任人回退演练完成前，不得写成“已支持”；CI/CD 与 SLA 不存在。

## 12. 目录级 AGENTS.md 约定

- [server/AGENTS.md](server/AGENTS.md)：服务端子树的迁移、事务、幂等、错误语义与集成测试执行细则。与本文件冲突时，红线以本文件为准，细则以 server/AGENTS.md 为准。
- 暂不为 `src/`、`e2e/`、`ops/`、`docs/` 单独建立：它们的工作规范已由本文件、`docs/operations/` 和 `docs/adr/` 覆盖。只有出现独立安全边界或明显不同的工作规范时才新增，且只补充根规则，不复制内容。
- 新增目录级 AGENTS.md 的判定：该子树有独立的运行边界、测试门槛或安全约束，且规则无法用根文件的几句话表达。

## 13. 待确认问题（需要用户决策）

1. ~~E2E 端口配置漂移~~ 已修复并于 2026-11-12 复跑通过，E2E 证据恢复（见 §11）。
2. ~~管理员引导与成员停用~~ 已实现应用内成员管理（`PATCH /api/admin/members/:id` + `BOOTSTRAP_ADMIN_SUBJECTS` 引导），2026-11-12 集成/E2E 复跑通过。
3. 预约 `completed` 状态：定义触发语义（到期自动完成、与借用联动或管理员处理），或明确标注不实现。
4. 幂等键保留期与清理策略（当前永久保留）。
5. 审计与个人信息的保留、匿名化与法定删除规则（PRD §5 已标注待处理）。
6. 生产部署责任：HTTPS 反向代理、OIDC 提供方、独立备份存储的责任人、手册与验收。
7. P1-011 人工验收（设备登记、借出、冲突预约、归还、超期/提醒、审计查询）结果，以及是否发布、是否进入 Phase 2。

## 14. 相关文档

- [PRD](docs/PRD.md) — 产品范围、业务红线、已确认决策与实现差距
- [TASKS](TASKS.md) — 三阶段任务、依赖、状态与验收门槛
- [ADR 索引与使用说明](docs/adr/README.md) — 架构记录规则与状态
- [ADR-0001](docs/adr/0001-frontend-baseline-react-ts-vite.md)、[ADR-0003](docs/adr/0003-server-authoritative-transaction-boundary.md)～[ADR-0008](docs/adr/0008-container-deployment-and-recovery.md) — 已接受的架构边界
- [发布、备份与恢复](docs/operations/release-recovery.md)
- [server/AGENTS.md](server/AGENTS.md) — 服务端子树执行细则

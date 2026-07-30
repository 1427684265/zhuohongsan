---
kind: dependency_management
name: 依赖管理 — npm + Vite + TypeScript 构建体系
category: dependency_management
scope:
    - '**'
source_files:
    - package.json
    - package-lock.json
    - tsconfig.json
    - vite.config.ts
---

本项目采用标准的 npm 生态进行依赖管理，配合 Vite 作为构建与开发服务器、TypeScript 作为编译工具、Vitest 作为测试框架。所有第三方依赖通过 `package.json` 声明，并通过 `package-lock.json`（lockfileVersion 3）锁定精确版本，确保构建可重现。

**使用的系统与工具**
- 包管理器：npm（由 `package-lock.json` 的 lockfileVersion 3 确认）
- 构建工具：Vite 8.x（`vite: ^8.1.5`）
- 类型系统：TypeScript 7.x（`typescript: ^7.0.2`），`tsconfig.json` 中启用 `moduleResolution: "bundler"` 以适配 Vite 的模块解析
- 测试框架：Vitest 4.x（`vitest: ^4.1.10`），在 `vite.config.ts` 中通过内置 test 配置启用
- 运行环境：Node.js（`@types/node: ^26.1.2`）

**关键文件与位置**
- `package.json`：唯一依赖声明入口，仅包含 `devDependencies`，无运行时依赖；scripts 定义了 `dev`、`build`、`preview`、`test`、`test:watch` 五个命令
- `package-lock.json`：npm 生成的锁文件，记录所有依赖及其子依赖的精确版本、完整性校验和安装来源（registry.npmjs.org）
- `tsconfig.json`：定义路径别名 `@shared/*`、`@server/*`、`@client/*` 指向 `src/shared`、`src/server`、`src/client`
- `vite.config.ts`：在 Vite 层同步配置相同的路径别名，并配置 Vitest 使用 Node 环境、全局 API

**架构与约定**
- 依赖分层清晰：项目为纯前端/本地游戏，所有依赖均为 `devDependencies`，无生产运行时依赖，符合单页应用+本地模拟服务器的定位
- 路径别名双端一致：TypeScript 编译器与 Vite 构建器均配置相同的 `@shared`、`@server`、`@client` 别名，保证跨层代码引用一致性
- 模块格式：项目声明 `"type": "module"`，统一使用 ES Module 语法
- 构建流程：`build` 脚本先执行 `tsc` 生成类型检查与声明文件，再执行 `vite build` 打包产物

**约束与规范**
- 依赖版本策略：全部使用 `^` 语义化版本前缀，允许小版本/补丁更新，但不接受破坏性大版本升级
- 无私有仓库或代理配置：所有包从官方 npm registry 下载，未配置 `.npmrc`、`pnpm-workspace.yaml`、`yarn.lock` 等替代方案
- 无 vendoring 策略：未将 `node_modules` 提交至版本控制，依赖通过 `package-lock.json` 锁定而非物理复制
- 路径别名是强制约定：`tsconfig.json` 的 `paths` 与 `vite.config.ts` 的 `resolve.alias` 必须保持一致，否则类型检查与构建会失败
- 测试依赖隔离：Vitest 作为 devDependency 独立于业务逻辑，测试通过 `tests/` 目录与源码分离
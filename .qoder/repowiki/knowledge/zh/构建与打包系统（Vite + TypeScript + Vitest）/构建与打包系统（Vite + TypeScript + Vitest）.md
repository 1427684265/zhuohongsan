---
kind: build_system
name: 构建与打包系统（Vite + TypeScript + Vitest）
category: build_system
scope:
    - '**'
source_files:
    - package.json
    - vite.config.ts
    - tsconfig.json
---

本项目采用 Vite 作为前端构建工具，结合 TypeScript 进行类型检查与编译，使用 Vitest 执行单元测试。整体构建流程简洁、轻量，面向浏览器端单页应用。

**构建工具链与脚本**
- 开发：`npm run dev` 启动 Vite 开发服务器
- 构建：`npm run build` 先通过 `tsc` 进行类型检查与声明文件生成，再调用 `vite build` 打包产物到 `dist/`
- 预览：`npm run preview` 本地预览构建产物
- 测试：`npm run test` 运行 Vitest 单次执行，`npm run test:watch` 进入监听模式

**路径别名与模块组织**
- Vite 与 TypeScript 双端均配置了 `@shared`、`@server`、`@client` 三个路径别名，分别指向 `src/shared`、`src/server`、`src/client`，确保跨层代码引用一致
- TypeScript 的 `paths` 映射与 Vite 的 `resolve.alias` 保持同步，保证 IDE 与构建器行为一致

**TypeScript 编译配置要点**
- 目标 ES2020，模块格式 ESNext，解析策略为 `bundler`（适配 Vite）
- 开启严格模式、isolatedModules、sourceMap、declaration 与 declarationMap，输出目录为 `./dist`，根目录为 `./src`
- 包含 `src/**/*.ts` 与 `tests/**/*.ts`，排除 `node_modules` 与 `dist`

**测试配置**
- Vitest 在 `vite.config.ts` 中启用全局 API（`globals: true`），运行环境为 Node.js
- 测试文件位于 `tests/` 目录，覆盖牌型识别、红3/红5规则、胜负判定等核心逻辑

**依赖管理**
- 所有构建与开发依赖（typescript、vite、vitest、@types/node）均以 devDependencies 形式声明于 `package.json`，无运行时依赖
- 版本锁定由 `package-lock.json` 管理

**产物与发布**
- 构建产物输出至 `dist/` 目录，未配置 Dockerfile、CI 流水线或发布脚本，当前为本地开发与预览为主的工作流
- 项目元信息（name、version、description、license）集中在 `package.json`，版本号遵循语义化版本（当前 1.0.0）
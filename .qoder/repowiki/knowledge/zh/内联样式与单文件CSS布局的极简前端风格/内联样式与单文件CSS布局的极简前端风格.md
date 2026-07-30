---
kind: frontend_style
name: 内联样式与单文件CSS布局的极简前端风格
category: frontend_style
scope:
    - '**'
source_files:
    - index.html
---

本项目的UI样式采用最简化的单文件内联方案，所有视觉表现集中在 `index.html` 的 `<style>` 标签中，未引入任何外部CSS框架、预处理器或样式模块化工具。

**样式系统与方法论**
- 纯原生CSS，无SCSS/Less/Sass等预处理器，无Tailwind等原子化CSS框架
- 使用BEM风格的类名命名（如 `.seat-top`、`.opponent.active`、`.played-cards.played-bottom`），通过修饰符类表达状态
- 全局样式通过 `* { margin: 0; padding: 0; box-sizing: border-box; }` 重置，采用CSS变量未定义，直接硬编码颜色值

**设计令牌与主题**
- 颜色体系：绿色渐变背景（#1a6b2e → #0d4a1a）、金色强调色（#ffd700）、红色/黑色牌面区分（#dc2626 / #1a1a2e）
- 字体栈：'PingFang SC', 'Microsoft YaHei', sans-serif，面向中文显示优化
- 阴影与动效：统一使用 `box-shadow` 和 `transform` 实现卡片悬浮、选中态及出牌动画

**布局策略**
- 桌面优先的绝对定位四方位布局（上/左/右/下座位），通过 `.seat-top/.seat-left/.seat-right` 配合 `position: absolute` + `transform` 居中
- Flexbox用于手牌区域（`.my-hand`）和操作按钮（`.actions`）的水平排列
- 响应式能力有限，主要依赖固定尺寸（牌面52×74px、小牌32×46px），无媒体查询断点

**组件化程度**
- 无组件框架（React/Vue/Svelte），纯HTML+JS操作DOM
- 样式按功能区块组织：头部信息栏、牌桌主体、玩家座位、出牌区、手牌区、操作按钮、日志面板、开始界面、弹窗
- JS中通过模板字符串动态生成卡牌元素并直接设置 `style` 属性（如 `style="display:none"`、`style="${delay}"`）

**构建与工具链**
- Vite作为开发服务器和构建工具，TypeScript编译后由Vite打包
- 无CSS linting、无样式测试、无自动化样式检查工具
- 样式代码与HTML结构耦合在单一文件中，无模块化拆分
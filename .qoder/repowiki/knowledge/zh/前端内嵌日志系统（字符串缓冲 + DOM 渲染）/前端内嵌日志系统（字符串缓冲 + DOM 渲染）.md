---
kind: logging_system
name: 前端内嵌日志系统（字符串缓冲 + DOM 渲染）
category: logging_system
scope:
    - '**'
source_files:
    - src/main.ts
    - src/client/game-client.ts
---

本仓库没有引入任何第三方日志框架，而是采用最简的前端内嵌日志方案：在 `src/main.ts` 和 `src/client/game-client.ts` 中分别维护一个 `string[]` 数组作为日志缓冲区，通过 `addLog()` 方法追加带时间戳的文本行，并在渲染时直接拼接为 HTML 插入到 `#logArea` 元素中。

具体实现方式：
- `src/main.ts`：全局 `logs: string[]` 变量，`addLog()` 将带 `[时间]` 前缀的 HTML 片段推入数组，超过 80 条自动丢弃最早的一条；`renderLog()` 将数组映射为 `<div class="log-entry">` 并滚动到底部。
- `src/client/game-client.ts`：实例级 `private log: string[]`，`addLog()` 格式化为 `[HH:mm:ss] 文本`，上限 50 条；提供 `getLog()` 暴露给外部渲染器。
- 错误路径使用原生 `console.error(e)` 输出。

日志内容以游戏事件为中心（如「轮到你出牌」「座位X 出了...」「爆3！」「对局结束」等），全部是面向玩家的提示性文本，而非结构化字段。日志面板支持折叠/展开（`toggleLog` 全局函数切换 `.collapsed` 类）。

该方案无日志级别、无格式化库、无远程或文件输出，仅服务于浏览器端的调试与用户反馈。
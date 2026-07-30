# 客户端SDK

<cite>
**本文档引用的文件**
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)
- [constants.ts](file://src/shared/constants.ts)
- [card.ts](file://src/shared/card.ts)
- [card-type.ts](file://src/shared/card-type.ts)
- [main.ts](file://src/main.ts)
- [package.json](file://package.json)
- [tsconfig.json](file://tsconfig.json)
- [vite.config.ts](file://vite.config.ts)
</cite>

## 目录
1. [简介](#简介)
2. [项目结构](#项目结构)
3. [核心组件](#核心组件)
4. [架构总览](#架构总览)
5. [详细组件分析](#详细组件分析)
6. [依赖分析](#依赖分析)
7. [性能考虑](#性能考虑)
8. [故障排查指南](#故障排查指南)
9. [结论](#结论)
10. [附录](#附录)

## 简介
本文件为卓鸿三游戏客户端SDK的使用文档，面向前端或Node.js环境下的集成与开发。文档涵盖安装与依赖、GameClient类的公共API（连接管理、游戏操作、事件监听）、状态管理、最佳实践、常见场景示例与调试技巧。读者无需深入服务端实现即可快速上手并稳定集成。

## 项目结构
仓库采用按职责分层的组织方式：
- src/client：客户端SDK核心，包含GameClient类与网络交互封装
- src/shared：协议、类型与常量定义，供前后端共享
- src/server：服务端逻辑（AI、房间、规则引擎等），用于本地联调与测试
- tests：单元测试
- 根配置：package.json、tsconfig.json、vite.config.ts

```mermaid
graph TB
subgraph "客户端"
GC["GameClient<br/>src/client/game-client.ts"]
end
subgraph "共享层"
P["协议<br/>src/shared/protocol.ts"]
T["类型<br/>src/shared/types.ts"]
C["常量<br/>src/shared/constants.ts"]
CD["牌模型<br/>src/shared/card.ts"]
CT["牌类型<br/>src/shared/card-type.ts"]
end
subgraph "服务端(可选)"
SE["游戏引擎<br/>src/server/game/game-engine.ts"]
RM["房间<br/>src/server/room/room.ts"]
AI["AI玩家<br/>src/server/ai/ai-player.ts"]
end
GC --> P
GC --> T
GC --> C
GC --> CD
GC --> CT
GC --> SE
GC --> RM
GC --> AI
```

图表来源
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)
- [constants.ts](file://src/shared/constants.ts)
- [card.ts](file://src/shared/card.ts)
- [card-type.ts](file://src/shared/card-type.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [room.ts](file://src/server/room/room.ts)
- [ai-player.ts](file://src/server/ai/ai-player.ts)

章节来源
- [package.json](file://package.json)
- [tsconfig.json](file://tsconfig.json)
- [vite.config.ts](file://vite.config.ts)

## 核心组件
- GameClient：客户端SDK的核心类，负责连接管理、消息收发、事件分发、状态同步与游戏操作调用。
- 共享协议与类型：通过 protocol.ts、types.ts、constants.ts 统一定义消息结构、枚举与常量，确保客户端与服务端一致。
- 数据模型：card.ts、card-type.ts 提供牌与牌类型的抽象，便于UI渲染与业务判断。

章节来源
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)
- [constants.ts](file://src/shared/constants.ts)
- [card.ts](file://src/shared/card.ts)
- [card-type.ts](file://src/shared/card-type.ts)

## 架构总览
客户端SDK以事件驱动为核心，围绕GameClient进行连接、消息编解码、状态同步与操作派发。整体流程如下：

```mermaid
sequenceDiagram
participant App as "应用代码"
participant Client as "GameClient"
participant Net as "网络传输"
participant Server as "服务端"
App->>Client : "初始化配置"
App->>Client : "connect()"
Client->>Net : "建立连接"
Net-->>Client : "连接成功回调"
Client-->>App : "事件 : connected"
App->>Client : "subscribe(event, handler)"
Client->>Client : "注册事件监听"
Server-->>Client : "推送消息(如 : 对局开始/出牌/结算)"
Client->>Client : "解析协议/更新状态"
Client-->>App : "触发对应事件"
App->>Client : "playCard(cardIds)"
Client->>Server : "发送操作请求"
Server-->>Client : "返回结果/广播状态"
Client-->>App : "事件 : playCardResult / stateUpdate"
```

图表来源
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)

## 详细组件分析

### GameClient 类概览
GameClient是SDK的入口类，提供以下能力：
- 连接管理：创建连接、重连策略、心跳保活、断开处理
- 消息路由：协议解析、命令分发、错误码映射
- 事件系统：订阅/取消订阅、事件参数传递、异步回调
- 状态管理：维护当前对局状态、玩家信息、手牌、出牌历史
- 游戏操作：出牌、抢庄、叫分、投降、重新开始等

```mermaid
classDiagram
class GameClient {
+connect(config) Promise~void~
+disconnect() void
+on(event, handler) void
+off(event, handler) void
+emit(event, payload) void
+getState() object
+setState(patch) void
+subscribe(event, handler) void
+unsubscribe(event) void
+playCard(cardIds) Promise~boolean~
+bid(amount) Promise~boolean~
+pass() Promise~boolean~
+startRound() Promise~boolean~
+reconnect(maxAttempts, delayMs) void
+setLogger(level) void
}
```

图表来源
- [game-client.ts](file://src/client/game-client.ts)

章节来源
- [game-client.ts](file://src/client/game-client.ts)

### 事件系统
- 事件类型：包括连接生命周期（connected/disconnected/reconnecting）、对局阶段（roundStart/roundEnd）、玩家动作（playCard/bid/pass）、状态更新（stateUpdate）等
- 回调函数：统一接收事件名与载荷对象，载荷由协议定义保证一致性
- 参数传递：所有事件载荷遵循 types.ts 中的接口定义，避免歧义
- 使用建议：在组件挂载时订阅，卸载时取消订阅；避免闭包捕获过期引用

```mermaid
flowchart TD
Start(["事件触发"]) --> Parse["解析事件名与载荷"]
Parse --> Validate{"载荷有效?"}
Validate --> |否| Error["记录错误并忽略"]
Validate --> |是| Dispatch["查找已注册的处理器"]
Dispatch --> HasHandler{"存在处理器?"}
HasHandler --> |否| Warn["输出警告日志"]
HasHandler --> |是| Invoke["异步调用处理器"]
Invoke --> End(["完成"])
Error --> End
Warn --> End
```

图表来源
- [game-client.ts](file://src/client/game-client.ts)
- [types.ts](file://src/shared/types.ts)

章节来源
- [game-client.ts](file://src/client/game-client.ts)
- [types.ts](file://src/shared/types.ts)

### 连接管理与重连
- 连接流程：初始化配置 -> 建立连接 -> 握手 -> 进入就绪状态
- 断线处理：自动检测心跳失败 -> 触发重连 -> 恢复订阅与状态
- 重连策略：指数退避、最大重试次数、延迟时间可配置
- 资源清理：断开后释放定时器、关闭Socket、清空未决请求

```mermaid
sequenceDiagram
participant App as "应用代码"
participant Client as "GameClient"
participant Net as "网络层"
participant Srv as "服务端"
App->>Client : "connect({host, port, token})"
Client->>Net : "建立连接"
Net-->>Client : "连接成功"
Client->>Srv : "发送握手消息"
Srv-->>Client : "握手成功"
Client-->>App : "事件 : connected"
Note over Client,Srv : "心跳保活"
Srv-->>Client : "心跳超时/异常"
Client->>Client : "触发重连策略"
Client-->>App : "事件 : reconnecting"
Client->>Net : "尝试重连"
Net-->>Client : "重连成功"
Client-->>App : "事件 : reconnected"
```

图表来源
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)

章节来源
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)

### 游戏操作API
- 出牌：传入牌ID数组，校验合法性后发送请求，等待服务端确认
- 叫分/抢庄：根据回合阶段限制调用时机
- 过牌/投降：结束当前回合或退出对局
- 开始对局：触发新一轮发牌与阶段推进

```mermaid
sequenceDiagram
participant UI as "界面层"
participant Client as "GameClient"
participant Srv as "服务端"
UI->>Client : "playCard([id1,id2,...])"
Client->>Client : "校验手牌与阶段"
Client->>Srv : "发送playCard请求"
Srv-->>Client : "返回结果{success, reason}"
Client-->>UI : "Promise resolve/reject"
Client-->>UI : "事件 : stateUpdate"
```

图表来源
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)

章节来源
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)

### 状态管理机制
- 获取状态：getState() 返回当前快照，包含对局阶段、玩家列表、手牌、分数等
- 更新状态：setState(patch) 局部合并更新，避免全量覆盖
- 状态同步：服务端推送 stateUpdate 事件，客户端自动合并
- 一致性保障：版本号或序列号防乱序，冲突时以服务端为准

```mermaid
flowchart TD
A["收到状态更新"] --> B["校验版本/序列号"]
B --> C{"是否最新?"}
C --> |否| D["丢弃旧状态"]
C --> |是| E["合并patch到当前状态"]
E --> F["触发stateUpdate事件"]
D --> G["继续等待新状态"]
F --> H["UI响应式更新"]
```

图表来源
- [game-client.ts](file://src/client/game-client.ts)
- [types.ts](file://src/shared/types.ts)

章节来源
- [game-client.ts](file://src/client/game-client.ts)
- [types.ts](file://src/shared/types.ts)

### 协议与类型
- 协议定义：统一的消息头、命令字、载荷结构，便于扩展与维护
- 类型约束：严格TS类型，减少运行时错误
- 常量规范：阶段枚举、错误码、默认值集中管理

章节来源
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)
- [constants.ts](file://src/shared/constants.ts)

### 数据模型
- 牌模型：花色、点数、大小王等属性，支持排序与比较
- 牌类型：顺子、连对、炸弹等组合类型，辅助规则判定

章节来源
- [card.ts](file://src/shared/card.ts)
- [card-type.ts](file://src/shared/card-type.ts)

## 依赖分析
- 运行时依赖：WebSocket或HTTP长连接（由网络层决定），JSON序列化
- 构建依赖：TypeScript编译、Vite打包（若前端使用）
- 内部依赖：GameClient依赖协议与类型模块，不直接耦合服务端实现

```mermaid
graph LR
App["应用代码"] --> GC["GameClient"]
GC --> Proto["协议/类型/常量"]
GC --> Net["网络传输"]
Net --> Srv["服务端"]
```

图表来源
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)
- [constants.ts](file://src/shared/constants.ts)

章节来源
- [package.json](file://package.json)
- [tsconfig.json](file://tsconfig.json)
- [vite.config.ts](file://vite.config.ts)

## 性能考虑
- 事件去抖与节流：高频状态更新时合并批量更新，避免频繁重绘
- 最小化状态拷贝：使用不可变数据结构或浅合并，降低GC压力
- 连接复用：保持单例连接，避免重复握手与内存泄漏
- 异步批处理：将多个操作合并为一次请求（如批量出牌）
- 日志级别：生产环境降低日志开销，仅保留关键错误与性能指标

## 故障排查指南
- 连接失败：检查主机/端口/令牌是否正确；查看网络层错误码；启用调试日志
- 事件未触发：确认订阅是否在连接成功后执行；检查事件名与载荷字段
- 状态不同步：核对版本号/序列号；观察stateUpdate顺序；必要时重置状态
- 操作被拒绝：检查回合阶段与权限；查看服务端返回原因
- 内存增长：定位未释放的事件监听器；避免闭包持有大对象

章节来源
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)

## 结论
GameClient提供了完整的客户端SDK能力，涵盖连接、事件、状态与游戏操作。通过严格的协议与类型约束，结合良好的事件与状态管理机制，开发者可以高效集成并构建稳定的游戏客户端。遵循最佳实践可获得更优的性能与可维护性。

## 附录

### 安装与依赖
- 环境要求：Node.js LTS 或现代浏览器
- 安装方式：通过包管理器引入SDK；或使用源码编译
- 构建配置：参考 tsconfig.json 与 vite.config.ts 设置模块与目标环境

章节来源
- [package.json](file://package.json)
- [tsconfig.json](file://tsconfig.json)
- [vite.config.ts](file://vite.config.ts)

### API调用示例（路径指引）
- 连接与事件订阅：参见入口文件示例
- 出牌与状态更新：参见客户端核心实现
- 错误处理与重试：参见连接管理与协议处理

章节来源
- [main.ts](file://src/main.ts)
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)

### 常见使用场景
- 登录与加入房间：连接后发送加入请求，订阅房间事件
- 回合内操作：根据阶段限制调用出牌/过牌/叫分
- 对局结束处理：监听结算事件，展示结果并准备下一局

章节来源
- [game-client.ts](file://src/client/game-client.ts)
- [types.ts](file://src/shared/types.ts)

### 调试技巧
- 开启详细日志：记录消息收发、状态变更与错误堆栈
- 模拟服务端：使用本地服务回放协议，验证客户端行为
- 断点与快照：在关键事件处理器处打断点，检查状态一致性

章节来源
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)
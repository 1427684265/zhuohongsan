# API参考

<cite>
**本文引用的文件**   
- [main.ts](file://src/main.ts)
- [game-client.ts](file://src/client/game-client.ts)
- [transport.ts](file://src/server/transport/transport.ts)
- [local-transport.ts](file://src/server/transport/local-transport.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)
- [constants.ts](file://src/shared/constants.ts)
- [card.ts](file://src/shared/card.ts)
- [card-type.ts](file://src/shared/card-type.ts)
- [room.ts](file://src/server/room/room.ts)
- [seat.ts](file://src/server/room/seat.ts)
- [human-seat.ts](file://src/server/room/human-seat.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [package.json](file://package.json)
</cite>

## 目录
1. [简介](#简介)
2. [项目结构](#项目结构)
3. [核心组件](#核心组件)
4. [架构总览](#架构总览)
5. [详细组件分析](#详细组件分析)
6. [依赖关系分析](#依赖关系分析)
7. [性能考虑](#性能考虑)
8. [故障排查指南](#故障排查指南)
9. [结论](#结论)
10. [附录](#附录)

## 简介
本参考文档面向“卓鸿三”游戏的API，覆盖WebSocket消息协议、公共接口定义、错误处理与客户端集成要点。由于本项目为单机/本地传输实现，未提供HTTP REST端点；所有交互通过WebSocket进行。文档将基于共享协议与类型定义，给出连接建立、消息格式、事件类型、版本管理与兼容性策略、限流与安全建议、监控指标以及常用调用示例和错误处理模式。

## 项目结构
项目采用分层组织：
- shared：跨进程/模块共享的协议、类型与常量
- server：服务端逻辑（房间、座位、游戏引擎、规则、AI、传输层）
- client：客户端SDK（WebSocket封装）
- main：应用入口

```mermaid
graph TB
subgraph "客户端"
C["game-client.ts"]
end
subgraph "服务端"
T["transport.ts / local-transport.ts"]
R["room.ts / seat.ts / human-seat.ts"]
G["game-engine.ts"]
Ru["rules-*.ts"]
A["ai-player.ts"]
end
subgraph "共享层"
P["protocol.ts"]
Ty["types.ts"]
Co["constants.ts"]
Ca["card.ts / card-type.ts"]
end
M["main.ts"]
C --> T
T --> R
R --> G
G --> Ru
G --> A
T --> P
R --> P
G --> P
C --> P
G --> Ty
R --> Ty
T --> Co
```

图表来源
- [main.ts](file://src/main.ts)
- [game-client.ts](file://src/client/game-client.ts)
- [transport.ts](file://src/server/transport/transport.ts)
- [local-transport.ts](file://src/server/transport/local-transport.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)
- [constants.ts](file://src/shared/constants.ts)
- [card.ts](file://src/shared/card.ts)
- [card-type.ts](file://src/shared/card-type.ts)
- [room.ts](file://src/server/room/room.ts)
- [seat.ts](file://src/server/room/seat.ts)
- [human-seat.ts](file://src/server/room/human-seat.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [ai-player.ts](file://src/server/ai/ai-player.ts)

章节来源
- [package.json](file://package.json)

## 核心组件
- 传输层（Transport）：抽象WebSocket通信能力，提供发送/订阅/广播等能力。本地实现用于单进程内消息分发。
- 房间与会座（Room/Seat/HumanSeat）：管理对局房间、玩家座位、人类玩家接入与状态。
- 游戏引擎（GameEngine）：驱动回合、出牌判定、胜负判定、事件广播。
- 规则集（Rules-*）：出牌规则、炸弹、红三/红五、敬酒等具体规则校验。
- AI玩家（AIPlayer）：非人类玩家的决策逻辑。
- 共享协议（Protocol/Types/Constants/Card*）：统一的消息结构、枚举、常量与卡牌模型。
- 客户端SDK（GameClient）：封装WebSocket连接、重连、消息编解码与事件回调。

章节来源
- [transport.ts](file://src/server/transport/transport.ts)
- [local-transport.ts](file://src/server/transport/local-transport.ts)
- [room.ts](file://src/server/room/room.ts)
- [seat.ts](file://src/server/room/seat.ts)
- [human-seat.ts](file://src/server/room/human-seat.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)
- [constants.ts](file://src/shared/constants.ts)
- [card.ts](file://src/shared/card.ts)
- [card-type.ts](file://src/shared/card-type.ts)
- [game-client.ts](file://src/client/game-client.ts)

## 架构总览
系统以“传输层—房间—游戏引擎—规则”的分层架构运行。客户端通过SDK连接传输层，传输层将消息路由到房间与会座，房间协调游戏引擎执行回合与规则校验，最终向相关客户端广播事件。

```mermaid
sequenceDiagram
participant Client as "客户端SDK"
participant Transport as "传输层"
participant Room as "房间"
participant Seat as "座位"
participant Engine as "游戏引擎"
participant Rules as "规则集"
Client->>Transport : "建立WebSocket连接"
Transport-->>Client : "连接成功/握手完成"
Client->>Transport : "加入房间/选择座位"
Transport->>Room : "转发加入请求"
Room->>Seat : "分配座位并初始化"
Room->>Engine : "启动对局/进入回合"
Client->>Transport : "发送出牌消息"
Transport->>Room : "转发出牌"
Room->>Engine : "提交出牌"
Engine->>Rules : "校验合法性"
Rules-->>Engine : "结果(合法/非法)"
Engine-->>Room : "更新状态/触发事件"
Room-->>Transport : "广播事件"
Transport-->>Client : "推送事件(状态/对手动作/胜利等)"
```

图表来源
- [game-client.ts](file://src/client/game-client.ts)
- [transport.ts](file://src/server/transport/transport.ts)
- [local-transport.ts](file://src/server/transport/local-transport.ts)
- [room.ts](file://src/server/room/room.ts)
- [seat.ts](file://src/server/room/seat.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [protocol.ts](file://src/shared/protocol.ts)

## 详细组件分析

### WebSocket 协议与消息规范
- 连接建立
  - 使用WebSocket建立长连接，连接成功后客户端可订阅房间与座位事件。
  - 心跳机制建议由传输层或客户端实现，超时断开后应自动重连。
- 消息格式
  - 所有消息为JSON对象，包含消息类型、载荷与可选元数据（如会话ID、时间戳）。
  - 消息类型由协议层统一定义，客户端与服务端需保持一致。
- 事件类型
  - 房间级：加入/离开、玩家上线/离线、对局开始/结束、状态同步。
  - 座位级：轮到出牌、出牌结果、被攻击/被保护、胜利/失败。
  - 全局级：服务器公告、维护通知。
- 错误处理
  - 错误消息包含错误码与描述，客户端应按错误码分类处理（重试、提示、退出房间等）。
  - 网络异常时客户端应指数退避重连，避免雪崩。

章节来源
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)
- [constants.ts](file://src/shared/constants.ts)
- [game-client.ts](file://src/client/game-client.ts)
- [transport.ts](file://src/server/transport/transport.ts)
- [local-transport.ts](file://src/server/transport/local-transport.ts)

### 房间与会座管理
- 房间生命周期
  - 创建房间、加入房间、准备就绪、开始对局、结算、销毁。
- 座位管理
  - 座位分配、人类/AI玩家绑定、座位状态（空闲/占用/准备/游戏中）。
- 事件广播
  - 房间状态变更、座位状态变更、对局阶段切换均通过传输层广播。

```mermaid
classDiagram
class Room {
+id : string
+state : enum
+players : array
+join(player)
+leave(player)
+start()
+broadcast(event)
}
class Seat {
+id : string
+playerId : string
+status : enum
+takeTurn()
+playCard(cards)
}
class HumanSeat {
+inputHandler(callback)
+confirmAction(action)
}
Room "1" o--> "many" Seat
Seat <|-- HumanSeat
```

图表来源
- [room.ts](file://src/server/room/room.ts)
- [seat.ts](file://src/server/room/seat.ts)
- [human-seat.ts](file://src/server/room/human-seat.ts)

章节来源
- [room.ts](file://src/server/room/room.ts)
- [seat.ts](file://src/server/room/seat.ts)
- [human-seat.ts](file://src/server/room/human-seat.ts)

### 游戏引擎与规则
- 游戏引擎职责
  - 回合控制、状态机推进、事件调度、胜负判定。
- 规则模块
  - 出牌合法性校验、炸弹判定、红三/红五特殊规则、敬酒流程等。
- AI玩家
  - 根据当前局面生成出牌策略，模拟人类行为。

```mermaid
flowchart TD
Start(["进入回合"]) --> CheckTurn["检查当前玩家"]
CheckTurn --> Input{"是否收到出牌?"}
Input --> |否| Wait["等待输入/超时"]
Input --> |是| Validate["规则校验"]
Validate --> Valid{"合法?"}
Valid --> |否| Reject["拒绝并提示"]
Valid --> |是| Apply["应用出牌效果"]
Apply --> Next{"是否满足结束条件?"}
Next --> |否| NextTurn["切换到下一位玩家"]
Next --> |是| EndRound["结算/判定胜负"]
NextTurn --> CheckTurn
EndRound --> Broadcast["广播结果"]
Reject --> CheckTurn
```

图表来源
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [ai-player.ts](file://src/server/ai/ai-player.ts)

章节来源
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [ai-player.ts](file://src/server/ai/ai-player.ts)

### 客户端SDK（GameClient）
- 功能要点
  - 连接管理：建立/断开、自动重连、断线恢复。
  - 消息编解码：按协议序列化/反序列化。
  - 事件订阅：房间事件、座位事件、全局事件。
  - 错误处理：网络异常、协议错误、业务错误分类处理。
- 最佳实践
  - 使用幂等操作，避免重复加入房间。
  - 对关键事件做本地缓存与去抖。
  - 合理设置心跳与超时，及时释放资源。

章节来源
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)

### HTTP 接口说明
- 本项目未实现HTTP REST端点，所有交互通过WebSocket完成。
- 如需扩展HTTP接口（如健康检查、配置获取），建议在现有传输层之上新增HTTP服务并与认证/限流模块集成。

[本节不直接分析具体文件]

## 依赖关系分析
- 耦合性
  - 传输层与协议/类型强耦合，确保消息一致性。
  - 房间与会座解耦于具体玩家类型，便于扩展AI/人类。
  - 规则模块独立，便于替换或新增规则。
- 外部依赖
  - WebSocket库（由运行时环境提供）
  - 序列化/反序列化（JSON）
- 潜在循环依赖
  - 通过共享协议与类型避免循环引用。

```mermaid
graph LR
Protocol["protocol.ts"] --> Transport["transport.ts"]
Types["types.ts"] --> GameEngine["game-engine.ts"]
Constants["constants.ts"] --> Transport
Card["card.ts / card-type.ts"] --> Rules["rules-*.ts"]
Room["room.ts"] --> Transport
Seat["seat.ts"] --> Room
HumanSeat["human-seat.ts"] --> Seat
GameEngine --> Rules
GameEngine --> Room
GameClient["game-client.ts"] --> Protocol
```

图表来源
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)
- [constants.ts](file://src/shared/constants.ts)
- [card.ts](file://src/shared/card.ts)
- [card-type.ts](file://src/shared/card-type.ts)
- [transport.ts](file://src/server/transport/transport.ts)
- [room.ts](file://src/server/room/room.ts)
- [seat.ts](file://src/server/room/seat.ts)
- [human-seat.ts](file://src/server/room/human-seat.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [game-client.ts](file://src/client/game-client.ts)

章节来源
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)
- [constants.ts](file://src/shared/constants.ts)
- [transport.ts](file://src/server/transport/transport.ts)
- [room.ts](file://src/server/room/room.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [game-client.ts](file://src/client/game-client.ts)

## 性能考虑
- 消息体积
  - 尽量精简载荷，仅传输必要字段；批量事件合并减少频繁IO。
- 并发与锁
  - 房间与引擎操作需保证线程安全，避免竞态条件。
- 内存管理
  - 及时释放断线用户资源，清理过期会话与缓存。
- 网络优化
  - 心跳间隔与超时合理配置；重连采用指数退避。
- 规则计算
  - 复杂规则可引入缓存或预计算，降低CPU峰值。

[本节提供通用指导，不直接分析具体文件]

## 故障排查指南
- 常见问题
  - 连接失败：检查端口、防火墙、WebSocket支持。
  - 消息丢失：确认心跳与重连策略；核对消息序列号。
  - 规则冲突：查看规则日志与输入参数；复现场景。
  - 内存泄漏：监控堆增长，定位未释放对象。
- 诊断步骤
  - 启用调试日志，记录出入站消息。
  - 隔离问题模块（传输/房间/引擎/规则）。
  - 最小化复现用例，逐步定位。
- 错误码与处理
  - 网络错误：重连或提示用户。
  - 协议错误：丢弃消息并上报。
  - 业务错误：展示友好提示，允许重试。

章节来源
- [game-client.ts](file://src/client/game-client.ts)
- [transport.ts](file://src/server/transport/transport.ts)
- [local-transport.ts](file://src/server/transport/local-transport.ts)
- [protocol.ts](file://src/shared/protocol.ts)

## 结论
本参考文档梳理了“卓鸿三”游戏的WebSocket API与核心组件，涵盖协议、房间与会座、游戏引擎与规则、客户端SDK及性能与安全建议。由于当前实现为本地传输，暂无HTTP REST端点。后续可扩展HTTP接口与认证/限流模块，以提升可观测性与安全性。

[本节总结性内容，不直接分析具体文件]

## 附录

### 消息协议与JSON Schema（概要）
- 消息头
  - type：字符串，消息类型
  - payload：对象，业务载荷
  - meta：对象，可选元数据（sessionId、timestamp等）
- 常见类型
  - 连接握手、加入房间、座位分配、出牌、状态同步、错误通知
- 示例（示意）
  - 连接成功：{type:"connect", payload:{}, meta:{}}
  - 出牌：{type:"play_cards", payload:{cards:[...], seatId:"..."}, meta:{}}
  - 错误：{type:"error", payload:{code:"INVALID_PLAY", message:"..."}, meta:{}}

[本节为概念性说明，不直接分析具体文件]

### 版本管理与向后兼容
- 版本号策略
  - 在消息头meta中携带version字段，服务端按版本路由处理。
- 兼容性保证
  - 新增字段默认忽略；废弃字段保留一段时间并输出警告。
  - 破坏性变更需升级主版本并提供迁移指引。

[本节为概念性说明，不直接分析具体文件]

### 客户端集成指南与最佳实践
- SDK使用
  - 初始化客户端，设置事件回调（连接、错误、房间事件、座位事件）。
  - 加入房间前检查版本与权限；失败时重试或降级。
- 重连策略
  - 指数退避+最大重试次数；断线期间队列化待发消息。
- 性能优化
  - 事件去抖与节流；批量渲染UI；避免阻塞主线程。

章节来源
- [game-client.ts](file://src/client/game-client.ts)
- [protocol.ts](file://src/shared/protocol.ts)

### 限流、安全与监控
- 限流
  - 按用户/IP限制消息速率；对高频操作（如出牌）做窗口限流。
- 安全
  - 输入校验与白名单；防重放攻击（nonce/timestamp）；敏感信息脱敏。
- 监控
  - 指标：连接数、QPS、延迟、错误率、内存/CPU；告警阈值与看板。

[本节提供通用指导，不直接分析具体文件]

### 常用API调用示例与错误处理模式
- 连接与加入
  - 建立连接→订阅房间→加入房间→等待座位分配
- 出牌流程
  - 选择手牌→发送出牌→接收校验结果→更新本地状态
- 错误处理
  - 网络异常：重连并重试
  - 协议错误：丢弃并上报
  - 业务错误：提示用户并允许修正

[本节为概念性说明，不直接分析具体文件]
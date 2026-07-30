# WebSocket接口

<cite>
**本文引用的文件**   
- [src/main.ts](file://src/main.ts)
- [src/server/transport/transport.ts](file://src/server/transport/transport.ts)
- [src/server/transport/local-transport.ts](file://src/server/transport/local-transport.ts)
- [src/server/room/room.ts](file://src/server/room/room.ts)
- [src/server/room/human-seat.ts](file://src/server/room/human-seat.ts)
- [src/server/game/game-engine.ts](file://src/server/game/game-engine.ts)
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
- [src/shared/types.ts](file://src/shared/types.ts)
- [src/client/game-client.ts](file://src/client/game-client.ts)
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
本文件为“卓鸿三”游戏的WebSocket API接口文档，覆盖连接建立、认证机制、消息协议、房间与游戏生命周期管理、心跳与断线重连策略等。文档面向客户端与服务端开发者，提供清晰的字段定义、校验规则与交互流程说明，帮助快速集成与稳定运行。

## 项目结构
本项目采用分层与按功能域组织的方式：
- 传输层：抽象传输接口与本地实现（用于进程内通信）
- 房间与会座：房间状态、座位管理与人类玩家接入点
- 游戏引擎：规则与对局控制
- 共享协议与类型：统一的协议定义与数据结构
- 客户端：浏览器或Node环境下的WebSocket客户端封装

```mermaid
graph TB
subgraph "客户端"
C["game-client.ts"]
end
subgraph "服务端"
T["transport.ts<br/>local-transport.ts"]
R["room.ts<br/>human-seat.ts"]
G["game-engine.ts"]
P["protocol.ts<br/>types.ts"]
M["main.ts"]
end
C --> |WebSocket| M
M --> T
T --> R
R --> G
R --> P
G --> P
```

图表来源
- [src/main.ts](file://src/main.ts)
- [src/server/transport/transport.ts](file://src/server/transport/transport.ts)
- [src/server/transport/local-transport.ts](file://src/server/transport/local-transport.ts)
- [src/server/room/room.ts](file://src/server/room/room.ts)
- [src/server/room/human-seat.ts](file://src/server/room/human-seat.ts)
- [src/server/game/game-engine.ts](file://src/server/game/game-engine.ts)
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
- [src/shared/types.ts](file://src/shared/types.ts)

章节来源
- [src/main.ts](file://src/main.ts)
- [src/server/transport/transport.ts](file://src/server/transport/transport.ts)
- [src/server/transport/local-transport.ts](file://src/server/transport/local-transport.ts)
- [src/server/room/room.ts](file://src/server/room/room.ts)
- [src/server/room/human-seat.ts](file://src/server/room/human-seat.ts)
- [src/server/game/game-engine.ts](file://src/server/game/game-engine.ts)
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
- [src/shared/types.ts](file://src/shared/types.ts)

## 核心组件
- 传输层（Transport）
  - 抽象了WebSocket的发送/接收能力，屏蔽底层差异
  - 负责消息编解码、心跳检测、断线重连回调
- 房间与会座（Room/Seat）
  - 管理房间状态、玩家座位、加入/离开、权限控制
  - 广播消息到房间内所有玩家
- 游戏引擎（GameEngine）
  - 维护对局状态、回合推进、胜负判定、事件分发
- 协议与类型（Protocol/Types）
  - 统一定义消息头、载荷结构、枚举值、校验规则
- 客户端（Client）
  - 封装连接、鉴权、消息收发、重连与错误处理

章节来源
- [src/server/transport/transport.ts](file://src/server/transport/transport.ts)
- [src/server/transport/local-transport.ts](file://src/server/transport/local-transport.ts)
- [src/server/room/room.ts](file://src/server/room/room.ts)
- [src/server/room/human-seat.ts](file://src/server/room/human-seat.ts)
- [src/server/game/game-engine.ts](file://src/server/game/game-engine.ts)
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
- [src/shared/types.ts](file://src/shared/types.ts)
- [src/client/game-client.ts](file://src/client/game-client.ts)

## 架构总览
下图展示了从客户端连接到消息流转的整体路径，以及各模块的职责边界。

```mermaid
sequenceDiagram
participant Client as "客户端"
participant Main as "主服务入口"
participant Transport as "传输层"
participant Room as "房间"
participant Seat as "座位(人类)"
participant Engine as "游戏引擎"
Client->>Main : "建立WebSocket连接"
Main->>Transport : "注册连接并初始化"
Transport-->>Client : "连接成功"
Client->>Transport : "发送鉴权消息"
Transport->>Room : "根据token查找/创建房间"
Room->>Seat : "分配座位并绑定会话"
Seat-->>Client : "返回玩家ID与初始信息"
Client->>Transport : "订阅房间消息"
Transport-->>Client : "推送房间广播/私有消息"
Room->>Engine : "转发玩家操作至引擎"
Engine-->>Room : "生成对局事件"
Room-->>Client : "广播状态同步/结果"
```

图表来源
- [src/main.ts](file://src/main.ts)
- [src/server/transport/transport.ts](file://src/server/transport/transport.ts)
- [src/server/room/room.ts](file://src/server/room/room.ts)
- [src/server/room/human-seat.ts](file://src/server/room/human-seat.ts)
- [src/server/game/game-engine.ts](file://src/server/game/game-engine.ts)

## 详细组件分析

### 传输层（Transport）
- 职责
  - 统一发送/接收消息，支持文本与二进制
  - 心跳检测与超时断开
  - 连接生命周期钩子（onConnect/onDisconnect）
  - 消息路由与过滤（按房间/玩家）
- 关键行为
  - 连接建立后要求鉴权，未鉴权限制部分操作
  - 心跳包格式由协议定义，服务端周期性检测
  - 断线自动触发清理与会话回收

```mermaid
classDiagram
class Transport {
+send(target, message) void
+broadcast(roomId, message) void
+onMessage(handler) void
+onConnect(handler) void
+onDisconnect(handler) void
+startHeartbeat(intervalMs) void
+stopHeartbeat() void
}
class LocalTransport {
+send(target, message) void
+broadcast(roomId, message) void
+onMessage(handler) void
+onConnect(handler) void
+onDisconnect(handler) void
+startHeartbeat(intervalMs) void
+stopHeartbeat() void
}
Transport <|-- LocalTransport : "实现"
```

图表来源
- [src/server/transport/transport.ts](file://src/server/transport/transport.ts)
- [src/server/transport/local-transport.ts](file://src/server/transport/local-transport.ts)

章节来源
- [src/server/transport/transport.ts](file://src/server/transport/transport.ts)
- [src/server/transport/local-transport.ts](file://src/server/transport/local-transport.ts)

### 房间与会座（Room/Seat）
- 职责
  - 房间生命周期：创建、加入、离开、销毁
  - 座位管理：分配、锁定、踢出、权限校验
  - 消息广播：全房间广播与定向私聊
- 关键行为
  - 加入前需通过鉴权与容量检查
  - 玩家操作先经座位校验再进入引擎
  - 房间状态变更时广播给所有成员

```mermaid
classDiagram
class Room {
+id string
+players Set~string~
+join(playerId, token) bool
+leave(playerId) void
+broadcast(message) void
+privateSend(toPlayerId, message) void
+state() object
}
class HumanSeat {
+playerId string
+roomId string
+ready() void
+action(actionPayload) void
+disconnect() void
}
Room "1" o-- "*" HumanSeat : "包含座位"
```

图表来源
- [src/server/room/room.ts](file://src/server/room/room.ts)
- [src/server/room/human-seat.ts](file://src/server/room/human-seat.ts)

章节来源
- [src/server/room/room.ts](file://src/server/room/room.ts)
- [src/server/room/human-seat.ts](file://src/server/room/human-seat.ts)

### 游戏引擎（GameEngine）
- 职责
  - 对局状态机：准备、发牌、出牌、结算
  - 规则执行：合法性校验、番型计算、胜负判定
  - 事件分发：将状态变化转化为消息推送
- 关键行为
  - 接收来自座位的操作请求，进行规则校验
  - 成功后推进状态并广播新状态
  - 失败则返回错误原因供客户端提示

```mermaid
flowchart TD
Start(["收到玩家操作"]) --> Validate["校验操作合法性"]
Validate --> Valid{"合法?"}
Valid --> |否| Reject["返回错误码与原因"]
Valid --> |是| Apply["应用规则并更新状态"]
Apply --> Broadcast["向房间广播新状态"]
Broadcast --> End(["完成"])
Reject --> End
```

图表来源
- [src/server/game/game-engine.ts](file://src/server/game/game-engine.ts)

章节来源
- [src/server/game/game-engine.ts](file://src/server/game/game-engine.ts)

### 协议与类型（Protocol/Types）
- 职责
  - 统一定义消息头（类型、版本、时间戳、签名等）
  - 定义各类业务消息的JSON Schema与校验规则
  - 定义枚举、常量与公共数据结构
- 关键内容
  - 连接建立与鉴权消息
  - 房间管理消息（加入、离开、邀请、踢人）
  - 游戏状态同步消息（回合、手牌、出牌、得分）
  - 玩家操作消息（出牌、抢庄、认输等）
  - 心跳与系统通知

```mermaid
erDiagram
MESSAGE_HEADER {
string type PK
number version
string timestamp
string trace_id
}
AUTH_REQUEST {
string token
string client_version
}
ROOM_JOIN {
string room_id
string player_name
}
GAME_STATE_SYNC {
string room_id
array players
object board
number round
number dealer_id
}
PLAYER_ACTION {
string action_type
any payload
}
HEARTBEAT {
string ping
}
MESSAGE_HEADER ||--o{ AUTH_REQUEST : "包含"
MESSAGE_HEADER ||--o{ ROOM_JOIN : "包含"
MESSAGE_HEADER ||--o{ GAME_STATE_SYNC : "包含"
MESSAGE_HEADER ||--o{ PLAYER_ACTION : "包含"
MESSAGE_HEADER ||--o{ HEARTBEAT : "包含"
```

图表来源
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
- [src/shared/types.ts](file://src/shared/types.ts)

章节来源
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
- [src/shared/types.ts](file://src/shared/types.ts)

### 客户端（Client）
- 职责
  - 建立WebSocket连接，处理握手与升级
  - 发送鉴权消息，订阅房间消息
  - 实现心跳、断线重连、错误处理与重试退避
- 关键行为
  - 连接失败指数退避重连
  - 心跳超时触发重连
  - 解析服务端消息并更新UI/状态

```mermaid
sequenceDiagram
participant UI as "界面逻辑"
participant Client as "game-client.ts"
participant WS as "WebSocket"
participant Server as "服务端"
UI->>Client : "发起连接"
Client->>WS : "new WebSocket(url)"
WS-->>Client : "open"
Client->>Server : "发送鉴权消息"
Server-->>Client : "鉴权结果"
Client->>Client : "注册消息处理器"
Client->>Client : "启动心跳定时器"
WS-->>Client : "收到消息"
Client->>UI : "渲染状态/提示"
WS-->>Client : "error/close"
Client->>Client : "触发重连策略"
```

图表来源
- [src/client/game-client.ts](file://src/client/game-client.ts)

章节来源
- [src/client/game-client.ts](file://src/client/game-client.ts)

## 依赖分析
- 模块耦合
  - main.ts 作为入口，装配传输层与路由
  - transport.ts 被 main.ts 使用，local-transport.ts 实现具体传输
  - room.ts 依赖 seat 与 engine，engine 依赖 protocol/types
  - client 仅依赖 shared 协议定义，保持前后端一致
- 外部依赖
  - WebSocket 标准API
  - 可选的二进制序列化库（如协议允许二进制传输）

```mermaid
graph LR
Main["main.ts"] --> Transport["transport.ts"]
Transport --> LocalT["local-transport.ts"]
Transport --> Room["room.ts"]
Room --> Seat["human-seat.ts"]
Room --> Engine["game-engine.ts"]
Engine --> Protocol["protocol.ts"]
Engine --> Types["types.ts"]
Client["game-client.ts"] --> Protocol
Client --> Types
```

图表来源
- [src/main.ts](file://src/main.ts)
- [src/server/transport/transport.ts](file://src/server/transport/transport.ts)
- [src/server/transport/local-transport.ts](file://src/server/transport/local-transport.ts)
- [src/server/room/room.ts](file://src/server/room/room.ts)
- [src/server/room/human-seat.ts](file://src/server/room/human-seat.ts)
- [src/server/game/game-engine.ts](file://src/server/game/game-engine.ts)
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
- [src/shared/types.ts](file://src/shared/types.ts)
- [src/client/game-client.ts](file://src/client/game-client.ts)

章节来源
- [src/main.ts](file://src/main.ts)
- [src/server/transport/transport.ts](file://src/server/transport/transport.ts)
- [src/server/transport/local-transport.ts](file://src/server/transport/local-transport.ts)
- [src/server/room/room.ts](file://src/server/room/room.ts)
- [src/server/room/human-seat.ts](file://src/server/room/human-seat.ts)
- [src/server/game/game-engine.ts](file://src/server/game/game-engine.ts)
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
- [src/shared/types.ts](file://src/shared/types.ts)
- [src/client/game-client.ts](file://src/client/game-client.ts)

## 性能考虑
- 消息体积
  - 尽量使用增量同步与差分更新，避免全量频繁推送
  - 对大对象（如牌组）采用压缩或分片传输
- 并发与锁
  - 房间与引擎操作加细粒度锁，避免全局阻塞
  - 心跳与定时任务独立线程/事件循环，避免阻塞业务
- 网络优化
  - 合理设置心跳间隔与超时阈值
  - 启用二进制传输以减少序列化开销（若协议支持）
- 资源回收
  - 断线及时释放内存与定时器
  - 房间销毁时清理所有引用，防止泄漏

[本节为通用指导，不直接分析具体文件]

## 故障排查指南
- 连接问题
  - 检查URL与端口、跨域配置、防火墙策略
  - 查看客户端日志中的错误码与重连次数
- 鉴权失败
  - 确认token有效期、签名算法与版本兼容
  - 核对服务端鉴权逻辑与客户端发送字段
- 心跳超时
  - 调整心跳间隔与超时阈值
  - 检查网络抖动与代理超时设置
- 消息丢失或乱序
  - 确保服务端广播顺序与客户端消费顺序一致
  - 必要时引入序列号与去重机制
- 房间异常
  - 检查座位容量与权限控制
  - 查看玩家离队时的清理逻辑是否完整

章节来源
- [src/server/transport/transport.ts](file://src/server/transport/transport.ts)
- [src/server/transport/local-transport.ts](file://src/server/transport/local-transport.ts)
- [src/server/room/room.ts](file://src/server/room/room.ts)
- [src/server/room/human-seat.ts](file://src/server/room/human-seat.ts)
- [src/server/game/game-engine.ts](file://src/server/game/game-engine.ts)
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
- [src/shared/types.ts](file://src/shared/types.ts)
- [src/client/game-client.ts](file://src/client/game-client.ts)

## 结论
本WebSocket接口以清晰的模块化设计实现了连接、鉴权、房间与对局管理的完整链路。通过统一的协议与类型定义，前后端保持一致的数据契约；借助传输层的心跳与重连机制，保障连接的稳定性。建议在生产环境中结合监控与日志完善可观测性，并根据实际负载调优心跳与消息大小。

[本节为总结性内容，不直接分析具体文件]

## 附录

### 连接建立与认证流程
- 客户端建立WebSocket连接
- 发送鉴权消息（包含token、客户端版本等）
- 服务端校验通过后返回玩家信息与房间上下文
- 客户端订阅房间消息并开始业务交互

```mermaid
sequenceDiagram
participant C as "客户端"
participant S as "服务端"
C->>S : "WebSocket握手"
C->>S : "鉴权消息(JSON)"
S-->>C : "鉴权结果(JSON)"
S-->>C : "初始房间状态(JSON)"
```

图表来源
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
- [src/shared/types.ts](file://src/shared/types.ts)
- [src/client/game-client.ts](file://src/client/game-client.ts)

章节来源
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
- [src/shared/types.ts](file://src/shared/types.ts)
- [src/client/game-client.ts](file://src/client/game-client.ts)

### 消息类型与Schema要点
- 消息头
  - type: 字符串，必填，标识消息类别
  - version: 数字，必填，协议版本
  - timestamp: 字符串或数字，必填，时间戳
  - trace_id: 字符串，选填，追踪ID
- 鉴权请求
  - token: 字符串，必填，身份令牌
  - client_version: 字符串，必填，客户端版本
- 房间加入
  - room_id: 字符串，必填
  - player_name: 字符串，必填
- 游戏状态同步
  - room_id: 字符串，必填
  - players: 数组，必填，玩家列表
  - board: 对象，必填，桌面状态
  - round: 数字，必填，当前回合
  - dealer_id: 字符串，必填，庄家ID
- 玩家操作
  - action_type: 字符串，必填，操作类型
  - payload: 任意，必填，操作参数
- 心跳
  - ping: 字符串，必填，心跳标识

章节来源
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
- [src/shared/types.ts](file://src/shared/types.ts)

### 客户端连接示例（步骤）
- 初始化WebSocket实例
- 监听连接打开事件，发送鉴权消息
- 注册消息处理器，区分房间广播与私有消息
- 启动心跳定时器，处理超时与重连
- 捕获错误并记录日志，必要时降级提示

章节来源
- [src/client/game-client.ts](file://src/client/game-client.ts)

### 心跳与断线处理策略
- 心跳间隔建议：30s以内，超时阈值：心跳间隔的1.5倍
- 连续失败N次触发重连，采用指数退避
- 断线后清理本地状态，等待重新鉴权
- 重连成功后恢复订阅与定时器

章节来源
- [src/server/transport/transport.ts](file://src/server/transport/transport.ts)
- [src/client/game-client.ts](file://src/client/game-client.ts)

### 二进制数据传输格式
- 当协议允许时，可使用二进制帧减少序列化开销
- 头部固定长度，随后为压缩后的payload
- 客户端与服务端需约定编码方式（如Base64或原始字节）
- 建议在调试阶段优先使用JSON，生产环境评估后切换二进制

章节来源
- [src/server/transport/transport.ts](file://src/server/transport/transport.ts)
- [src/shared/protocol.ts](file://src/shared/protocol.ts)
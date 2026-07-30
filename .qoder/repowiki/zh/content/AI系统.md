# AI系统

<cite>
**本文档引用的文件**   
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [seat.ts](file://src/server/room/seat.ts)
- [human-seat.ts](file://src/server/room/human-seat.ts)
- [card-type.ts](file://src/shared/card-type.ts)
- [card.ts](file://src/shared/card.ts)
- [constants.ts](file://src/shared/constants.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)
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
本技术文档面向卓鸿三AI对战系统的AI子系统，系统性阐述AI决策算法的实现原理与扩展方式。内容涵盖牌型评估、出牌策略、对手行为预测、难度调节机制、AI玩家类继承结构与扩展点、与游戏引擎的集成（事件监听与动作执行）、性能优化建议与调试技巧，以及新增或修改AI策略的实践方法。读者无需深入底层实现即可理解并扩展AI能力。

## 项目结构
本项目采用分层组织：共享类型与常量位于 shared；服务端包含房间、游戏引擎、规则集与AI模块；客户端负责UI交互。AI子系统位于 server/ai，通过抽象座位与人类座位基类进行统一接入，并由游戏引擎驱动回合与事件分发。

```mermaid
graph TB
subgraph "共享层"
CT["card-type.ts"]
CARD["card.ts"]
CONST["constants.ts"]
PROTO["protocol.ts"]
TYPES["types.ts"]
end
subgraph "服务端"
SEAT["seat.ts"]
HUMAN["human-seat.ts"]
ROOM["room.ts"]
ENGINE["game-engine.ts"]
RULES_PLAY["rules-play.ts"]
RULES_BOMB["rules-bomb.ts"]
RULES_RED3["rules-red3.ts"]
RULES_RED5["rules-red5.ts"]
RULES_TRIBUTE["rules-tribute.ts"]
RULES_WIN["rules-win.ts"]
AI["ai-player.ts"]
end
CT --> ENGINE
CARD --> ENGINE
CONST --> ENGINE
PROTO --> ENGINE
TYPES --> ENGINE
SEAT --> HUMAN
SEAT --> AI
HUMAN --> ROOM
AI --> ROOM
ROOM --> ENGINE
ENGINE --> RULES_PLAY
ENGINE --> RULES_BOMB
ENGINE --> RULES_RED3
ENGINE --> RULES_RED5
ENGINE --> RULES_TRIBUTE
ENGINE --> RULES_WIN
```

图表来源
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [seat.ts](file://src/server/room/seat.ts)
- [human-seat.ts](file://src/server/room/human-seat.ts)
- [card-type.ts](file://src/shared/card-type.ts)
- [card.ts](file://src/shared/card.ts)
- [constants.ts](file://src/shared/constants.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)

章节来源
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [seat.ts](file://src/server/room/seat.ts)
- [human-seat.ts](file://src/server/room/human-seat.ts)
- [card-type.ts](file://src/shared/card-type.ts)
- [card.ts](file://src/shared/card.ts)
- [constants.ts](file://src/shared/constants.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)

## 核心组件
- AI玩家类：封装AI决策流程，包括手牌整理、牌型识别、候选出牌生成、评分与选择、出牌执行与状态更新。
- 座位抽象：定义玩家通用接口（如持有手牌、出牌、接收事件），人类座位与AI座位均继承自该抽象。
- 游戏引擎：管理回合推进、事件分发、胜负判定、规则校验与调用各规则模块。
- 规则模块：分别处理出牌合法性、炸弹判定、红桃/红五特殊规则、敬酒逻辑与胜利条件。
- 共享类型：卡牌、牌型枚举、协议消息与全局常量，为AI与引擎提供统一数据结构。

章节来源
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [seat.ts](file://src/server/room/seat.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [card-type.ts](file://src/shared/card-type.ts)
- [card.ts](file://src/shared/card.ts)
- [constants.ts](file://src/shared/constants.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)

## 架构总览
AI系统与游戏引擎通过事件驱动协作：引擎在每回合触发“需要出牌”事件，AI基于当前手牌与场上局势计算最优出牌，并通过统一接口提交动作；引擎校验后广播结果，更新全局状态。

```mermaid
sequenceDiagram
participant Engine as "游戏引擎"
participant Seat as "座位抽象"
participant AI as "AI玩家"
participant Rules as "规则模块"
participant Room as "房间"
Engine->>Seat : "触发回合事件(轮到某座位)"
Seat-->>Engine : "确认角色类型"
Engine->>AI : "请求出牌决策(手牌, 局面信息)"
AI->>Rules : "校验候选出牌合法性"
Rules-->>AI : "返回合法候选集合"
AI->>AI : "评估候选并选择最优出牌"
AI-->>Engine : "提交出牌动作"
Engine->>Rules : "最终合法性校验"
Rules-->>Engine : "校验结果"
Engine->>Room : "广播出牌结果"
Engine->>Engine : "更新状态/进入下一回合"
```

图表来源
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [seat.ts](file://src/server/room/seat.ts)

## 详细组件分析

### AI玩家类与继承结构
AI玩家继承自座位抽象，复用统一的座位能力（手牌管理、事件订阅、动作提交），并在决策阶段注入策略逻辑。人类座位则用于真实玩家输入。

```mermaid
classDiagram
class 座位抽象 {
+手牌列表
+出牌(动作)
+订阅事件()
+处理事件()
}
class 人类座位 {
+用户输入处理()
}
class AI玩家 {
+难度参数
+策略配置
+决策循环()
+评估候选()
+选择最优出牌()
}
座位抽象 <|-- 人类座位
座位抽象 <|-- AI玩家
```

图表来源
- [seat.ts](file://src/server/room/seat.ts)
- [human-seat.ts](file://src/server/room/human-seat.ts)
- [ai-player.ts](file://src/server/ai/ai-player.ts)

章节来源
- [seat.ts](file://src/server/room/seat.ts)
- [human-seat.ts](file://src/server/room/human-seat.ts)
- [ai-player.ts](file://src/server/ai/ai-player.ts)

### 牌型评估与出牌策略
AI的决策流程分为三个阶段：候选生成、评估打分、选择执行。候选生成依赖规则模块确保合法性；评估打分结合手牌强度、剩余张数、对手历史出牌模式与当前局势；选择执行将最优候选提交给引擎。

```mermaid
flowchart TD
Start(["开始"]) --> Gather["收集局面信息<br/>手牌/上家出牌/已出牌堆"]
Gather --> Generate["生成候选出牌<br/>按规则过滤非法组合"]
Generate --> Score{"是否可评估?"}
Score --> |否| Fallback["回退策略<br/>最小单牌/顺子/对子"]
Score --> |是| Evaluate["评估打分<br/>强度/风险/收益"]
Evaluate --> Select["选择最高分候选"]
Select --> Submit["提交出牌动作"]
Submit --> End(["结束"])
```

图表来源
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)

章节来源
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)

### 对手行为预测
AI通过记录对手的历史出牌序列与频率，构建简单模型以预测其可能的应对策略（如倾向打大对、频繁使用炸弹等）。预测结果影响评估函数权重，使AI更灵活地调整出牌顺序与节奏。

章节来源
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [types.ts](file://src/shared/types.ts)
- [protocol.ts](file://src/shared/protocol.ts)

### 难度调节机制
AI难度由一组可调参数控制，例如：
- 探索深度：候选搜索范围与模拟步数
- 随机扰动：引入噪声以避免确定性过强
- 保守/激进系数：影响炸弹使用与抢跑倾向
- 学习窗口：对手行为统计的时间跨度
通过调整这些参数，可在不同场景下平衡AI的智能程度与响应速度。

章节来源
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [constants.ts](file://src/shared/constants.ts)

### 与游戏引擎的集成
AI通过订阅引擎事件获取回合信息，并在需要时提交出牌动作。引擎负责调度、校验与广播，保证多端一致性。

```mermaid
sequenceDiagram
participant Engine as "游戏引擎"
participant AI as "AI玩家"
participant Rules as "规则模块"
Engine->>AI : "事件 : 轮到我出牌"
AI->>Rules : "查询合法出牌"
Rules-->>AI : "返回候选集合"
AI->>AI : "评估并选择最优出牌"
AI-->>Engine : "提交动作 : 出牌"
Engine->>Rules : "最终校验"
Rules-->>Engine : "通过/拒绝"
Engine-->>AI : "结果通知"
```

图表来源
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)

章节来源
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [ai-player.ts](file://src/server/ai/ai-player.ts)

### 自定义AI策略与扩展点
- 策略接口：在AI玩家中定义策略钩子（如评估函数、候选生成器、对手建模器），便于替换或叠加。
- 规则扩展：新增牌型或特殊规则时，扩展对应规则模块并在候选生成阶段注册。
- 难度配置：通过配置文件或运行时参数注入新策略参数，支持热切换。
- 测试用例：为新增策略编写单元测试，覆盖边界牌型与极端局面。

章节来源
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)

### 代码示例路径（不展示具体代码）
- 决策主循环与候选生成：[ai-player.ts](file://src/server/ai/ai-player.ts)
- 出牌合法性校验：[rules-play.ts](file://src/server/game/rules-play.ts)
- 炸弹判定与优先级：[rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- 红桃/红五特殊规则：[rules-red3.ts](file://src/server/game/rules-red3.ts), [rules-red5.ts](file://src/server/game/rules-red5.ts)
- 敬酒逻辑与约束：[rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- 胜利条件检查：[rules-win.ts](file://src/server/game/rules-win.ts)
- 共享牌型与卡牌定义：[card-type.ts](file://src/shared/card-type.ts), [card.ts](file://src/shared/card.ts)
- 协议消息与事件结构：[protocol.ts](file://src/shared/protocol.ts), [types.ts](file://src/shared/types.ts)

## 依赖关系分析
AI子系统依赖共享类型与规则模块，受游戏引擎调度，并与房间层交互。耦合点集中在事件协议与规则接口，降低直接依赖有助于扩展与维护。

```mermaid
graph LR
AI["AI玩家"] --> RULES["规则模块"]
AI --> TYPES["共享类型"]
AI --> PROTO["协议消息"]
ENGINE["游戏引擎"] --> AI
ENGINE --> RULES
ROOM["房间"] --> ENGINE
```

图表来源
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [card-type.ts](file://src/shared/card-type.ts)
- [card.ts](file://src/shared/card.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)

章节来源
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [card-type.ts](file://src/shared/card-type.ts)
- [card.ts](file://src/shared/card.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)

## 性能考虑
- 候选剪枝：优先过滤明显劣质的组合，减少评估开销。
- 缓存策略：对常见牌型与局面哈希进行结果缓存，避免重复计算。
- 异步决策：在长思考模式下使用后台线程或队列，避免阻塞引擎主循环。
- 增量更新：仅对变化部分重新评估，而非全量重算。
- 复杂度控制：限制搜索深度与分支因子，平衡智能与延迟。

## 故障排查指南
- 出牌被拒绝：检查规则模块的合法性校验与协议字段是否正确。
- 决策卡顿：定位候选生成与评估函数的瓶颈，增加日志与计时。
- 对手预测偏差：扩大学习窗口或调整权重，验证历史数据完整性。
- 难度异常：核对难度参数范围与默认值，确保配置生效。
- 事件丢失：确认引擎事件分发与订阅链路，检查消息序列化。

章节来源
- [ai-player.ts](file://src/server/ai/ai-player.ts)
- [game-engine.ts](file://src/server/game/game-engine.ts)
- [rules-play.ts](file://src/server/game/rules-play.ts)
- [rules-bomb.ts](file://src/server/game/rules-bomb.ts)
- [rules-red3.ts](file://src/server/game/rules-red3.ts)
- [rules-red5.ts](file://src/server/game/rules-red5.ts)
- [rules-tribute.ts](file://src/server/game/rules-tribute.ts)
- [rules-win.ts](file://src/server/game/rules-win.ts)
- [protocol.ts](file://src/shared/protocol.ts)
- [types.ts](file://src/shared/types.ts)

## 结论
卓鸿三AI系统通过清晰的继承结构与模块化规则设计，实现了可扩展、可配置的AI决策框架。借助事件驱动的引擎集成与灵活的难度调节机制，开发者可以便捷地定制策略、优化性能并进行有效调试。建议在新增策略时遵循现有接口约定，完善测试覆盖，并结合实际对局数据进行持续调优。

## 附录
- 最佳实践
  - 将复杂评估函数拆分为独立模块，便于替换与测试。
  - 使用统一的日志与指标采集，量化AI表现。
  - 定期回归测试关键牌型与边界情况。
- 常见问题
  - 规则变更未同步到AI候选生成导致非法出牌。
  - 难度参数越界造成AI行为异常。
  - 事件时序错误引发状态不一致。
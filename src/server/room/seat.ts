/**
 * 捉红三 - 座位抽象
 * 人类玩家和 AI 玩家统一接口
 */

import type { Card, Faction, SeatInfo, PlayerAction, ActionType } from '../../shared/types';

/** 等待玩家动作的请求 */
export interface ActionRequest {
  type: ActionType;
  /** 可选的手牌（AI 需要，人类通过 UI 看） */
  hand?: Card[];
  /** 附加参数 */
  params?: Record<string, unknown>;
}

/** 座位接口：人类和 AI 都实现 */
export interface ISeat {
  readonly seatIndex: number;
  readonly isAI: boolean;
  readonly name: string;

  /** 手牌 */
  hand: Card[];

  /** 阵营 */
  faction: Faction;

  /** 是否已出完牌 */
  isEliminated: boolean;

  /** 完成名次 */
  finishRank?: number;

  /** 请求玩家做一个决策 */
  requestAction(request: ActionRequest): Promise<PlayerAction>;

  /** 通知玩家一个游戏事件（无需回复） */
  notify(event: GameEvent): void;

  /** 获取公开信息 */
  getSeatInfo(): SeatInfo;
}

/** 游戏事件（通知用） */
export interface GameEvent {
  type: string;
  data?: Record<string, unknown>;
}

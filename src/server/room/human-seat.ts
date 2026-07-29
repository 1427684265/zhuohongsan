/**
 * 捉红三 - 人类玩家座位实现
 * 单机版：通过共享 ActionDispatcher 与客户端 UI 通信
 */

import type { Card, Faction, SeatInfo, PlayerAction } from '../../shared/types';
import { ActionType } from '../../shared/types';
import type { ISeat, ActionRequest, GameEvent } from '../room/seat';

/** 动作分发器：连接 UI 和 HumanSeat */
export class ActionDispatcher {
  private pendingResolve: ((action: PlayerAction) => void) | null = null;
  private currentRequest: ActionRequest | null = null;
  private onActionNeeded: ((request: ActionRequest) => void) | null = null;

  /** HumanSeat 调用：等待玩家操作 */
  waitForAction(request: ActionRequest): Promise<PlayerAction> {
    this.currentRequest = request;
    return new Promise<PlayerAction>(resolve => {
      this.pendingResolve = resolve;
      if (this.onActionNeeded) {
        this.onActionNeeded(request);
      }
    });
  }

  /** UI 调用：提交玩家操作 */
  submitAction(action: PlayerAction): void {
    if (this.pendingResolve) {
      const resolve = this.pendingResolve;
      this.pendingResolve = null;
      this.currentRequest = null;
      resolve(action);
    }
  }

  /** UI 注册：当需要玩家操作时的回调 */
  setOnActionNeeded(callback: (request: ActionRequest) => void): void {
    this.onActionNeeded = callback;
  }

  /** 当前是否有待处理的操作 */
  hasPendingAction(): boolean {
    return this.pendingResolve !== null;
  }

  getCurrentRequest(): ActionRequest | null {
    return this.currentRequest;
  }
}

export class HumanSeat implements ISeat {
  readonly seatIndex: number;
  readonly isAI = false;
  readonly name: string;
  hand: Card[] = [];
  faction: Faction = 'unknown' as Faction;
  isEliminated = false;
  finishRank?: number;

  private dispatcher: ActionDispatcher;

  constructor(seatIndex: number, name: string, dispatcher: ActionDispatcher) {
    this.seatIndex = seatIndex;
    this.name = name;
    this.dispatcher = dispatcher;
  }

  async requestAction(request: ActionRequest): Promise<PlayerAction> {
    return this.dispatcher.waitForAction(request);
  }

  notify(event: GameEvent): void {
    // 事件通知（可选）
  }

  getSeatInfo(): SeatInfo {
    return {
      seatIndex: this.seatIndex,
      isAI: false,
      name: this.name,
      handCount: this.hand.length,
      faction: this.faction,
      isEliminated: this.isEliminated,
      finishRank: this.finishRank,
    };
  }
}

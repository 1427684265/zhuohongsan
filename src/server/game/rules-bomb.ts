/**
 * 捉红三 - 爆3 & 超级炸弹规则
 */

import type { Card } from '../../shared/types';
import { Suit, Rank } from '../../shared/types';
import { findHeart3, findDiamond3 } from '../../shared/card';

/** 爆3权限校验结果 */
export interface Bomb3CheckResult {
  canBomb3: boolean;
  reason?: string;
}

/**
 * 判断玩家是否有爆3权限
 * 仅持有红桃3的玩家拥有爆3权限
 */
export function canBomb3(hand: Card[]): boolean {
  return !!findHeart3(hand);
}

/**
 * 判断方块3持有者是否可以跟报
 * 前提：红桃3玩家已爆3
 */
export function canFollowBomb3(hand: Card[], bomb3Triggered: boolean): boolean {
  if (!bomb3Triggered) return false;
  return !!findDiamond3(hand);
}

/**
 * 爆3后的效果
 * 红桃3变为万能牌，可替代点数4
 */
export interface Bomb3Effect {
  heart3IsWild: boolean;
  /** 红桃3玩家的座位号 */
  triggerSeat: number;
  /** 跟报玩家座位号（-1表示无人跟报） */
  followSeat: number;
}

/**
 * 创建爆3效果
 */
export function createBomb3Effect(
  triggerSeat: number,
  followSeat: number = -1
): Bomb3Effect {
  return {
    heart3IsWild: true,
    triggerSeat,
    followSeat,
  };
}

/**
 * 检查超级炸弹是否合法
 * 万能红桃3 + 4张真实4 = 5张4超级炸弹
 */
export function isSuperBombValid(cards: Card[], heart3IsWild: boolean): boolean {
  if (!heart3IsWild || cards.length !== 5) return false;

  let wildHeart3Count = 0;
  let realFourCount = 0;

  for (const card of cards) {
    if (card.suit === Suit.Heart && card.rank === Rank.Three) {
      wildHeart3Count++;
    } else if (card.rank === Rank.Four) {
      realFourCount++;
    } else {
      return false;
    }
  }

  return wildHeart3Count === 1 && realFourCount === 4;
}

/**
 * 获取方块3持有者的座位号
 */
export function findDiamond3Seat(hands: Card[][]): number {
  for (let i = 0; i < hands.length; i++) {
    if (findDiamond3(hands[i])) return i;
  }
  return -1;
}

/**
 * 获取红桃3持有者的座位号
 */
export function findHeart3Seat(hands: Card[][]): number {
  for (let i = 0; i < hands.length; i++) {
    if (findHeart3(hands[i])) return i;
  }
  return -1;
}

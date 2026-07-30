/**
 * 捉红三 - 红桃5 解放 & 强制出牌规则
 */

import type { Card } from '../../shared/types';
import { Suit, Rank } from '../../shared/types';
import { findHeart5, findAllFives } from '../../shared/card';

/** 红5强制出牌校验结果 */
export interface Red5CheckResult {
  valid: boolean;
  reason?: string;
}

/**
 * 判断玩家是否有解放权限
 * 仅手牌持有红桃5的玩家拥有解放按钮
 */
export function canLiberate(hand: Card[]): boolean {
  return !!findHeart5(hand);
}

/**
 * 首轮出牌强制红5规则校验
 * 本局首轮出牌必须携带红桃5
 * @param hand 当前手牌
 * @param cards 要打出的牌
 * @param isFirstPlayOfRound 是否为本局首轮出牌
 * @param liberated 是否已解放
 */
export function checkRed5FirstPlay(
  hand: Card[],
  cards: Card[],
  isFirstPlayOfRound: boolean,
  liberated: boolean
): Red5CheckResult {
  // 已解放或非首轮，不受限制
  if (liberated || !isFirstPlayOfRound) {
    return { valid: true };
  }

  // 检查手牌是否有红桃5
  const heart5 = findHeart5(hand);
  if (!heart5) {
    // 没有红桃5，不受此规则限制
    return { valid: true };
  }

  // 首轮必须携带红桃5
  const hasHeart5 = cards.some(c => c.suit === Suit.Heart && c.rank === Rank.Five);
  if (!hasHeart5) {
    return {
      valid: false,
      reason: '首轮出牌必须携带红桃5',
    };
  }

  return { valid: true };
}

/**
 * 红桃5优先级规则（不解放时）
 * 红桃5 > 方块5 > 黑色5
 * 手牌有红桃5必须先出完，才可出方块5
 * @param hand 当前手牌
 * @param cards 要打出的牌
 * @param liberated 是否已解放
 */
export function checkRed5Priority(
  hand: Card[],
  cards: Card[],
  liberated: boolean
): Red5CheckResult {
  if (liberated) return { valid: true };

  const playedFives = cards.filter(c => c.rank === Rank.Five);
  if (playedFives.length === 0) return { valid: true };

  const handHeart5 = findHeart5(hand);
  const handDiamond5 = hand.find(c => c.suit === Suit.Diamond && c.rank === Rank.Five);

  // 手牌有红桃5时，出5必须带红桃5
  if (handHeart5) {
    const hasHeart5InPlay = playedFives.some(c => c.suit === Suit.Heart);
    if (!hasHeart5InPlay) {
      return {
        valid: false,
        reason: '手牌有红桃5时，出5必须优先出红桃5',
      };
    }
  }

  // 手牌有方块5（红桃5已出完）时，出5必须带方块5
  if (!handHeart5 && handDiamond5) {
    const hasDiamond5InPlay = playedFives.some(c => c.suit === Suit.Diamond);
    if (!hasDiamond5InPlay) {
      return {
        valid: false,
        reason: '红桃5已出完，出5必须优先出方块5',
      };
    }
  }

  return { valid: true };
}

/**
 * 获取红桃5持有者的座位号
 */
export function findHeart5Seat(hands: Card[][]): number {
  for (let i = 0; i < hands.length; i++) {
    if (findHeart5(hands[i])) return i;
  }
  return -1;
}

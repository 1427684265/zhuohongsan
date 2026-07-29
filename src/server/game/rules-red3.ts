/**
 * 捉红三 - 红3强制出牌规则
 * 核心优先级：红桃3 > 方块3 > 黑色3
 */

import type { Card } from '../../shared/types';
import { Suit, Rank } from '../../shared/types';
import { findHeart3, findDiamond3, findAllThrees } from '../../shared/card';

/** 红3出牌校验结果 */
export interface Red3CheckResult {
  valid: boolean;
  reason?: string;
}

/**
 * 校验出牌是否符合红3强制出牌规则
 * @param hand 当前手牌（出牌前）
 * @param cards 要打出的牌
 */
export function checkRed3Rule(hand: Card[], cards: Card[]): Red3CheckResult {
  // 如果打出的牌中没有3，则不受红3规则限制
  const playedThrees = cards.filter(c => c.rank === Rank.Three);
  if (playedThrees.length === 0) {
    return { valid: true };
  }

  // 手牌中的红3
  const handHeart3 = findHeart3(hand);
  const handDiamond3 = findDiamond3(hand);
  const handAllThrees = findAllThrees(hand);
  const handBlack3s = handAllThrees.filter(c =>
    c.suit === Suit.Spade || c.suit === Suit.Club
  );

  // 判断玩家属于哪种情况
  const hasHeart3 = !!handHeart3;
  const hasDiamond3 = !!handDiamond3;

  // 情况1：独红玩家（同时持有红桃3+方块3）
  if (hasHeart3 && hasDiamond3) {
    return checkSoloRed3Play(hand, cards, handHeart3, handDiamond3, handBlack3s);
  }

  // 情况2：仅持有红桃3
  if (hasHeart3 && !hasDiamond3) {
    return checkHeart3OnlyPlay(hand, cards, handHeart3, handBlack3s);
  }

  // 情况3：仅持有方块3
  if (!hasHeart3 && hasDiamond3) {
    return checkDiamond3OnlyPlay(hand, cards, handDiamond3, handBlack3s);
  }

  // 情况4：黑方玩家（无红3），无限制
  return { valid: true };
}

/**
 * 独红玩家校验（红桃3+方块3+黑3）
 * 阶段1：手牌仍有红桃3 → 必须带红桃3，不可跳过方块3单配黑3
 * 阶段2：红桃3已出完 → 必须带方块3，不可单独出黑3
 * 阶段3：红3全出完 → 黑3自由出
 */
function checkSoloRed3Play(
  hand: Card[],
  cards: Card[],
  heart3: Card,
  diamond3: Card,
  black3s: Card[]
): Red3CheckResult {
  const playedHeart3 = cards.some(c => c.id === heart3.id);
  const playedDiamond3 = cards.some(c => c.id === diamond3.id);
  const playedBlack3s = cards.filter(c => black3s.some(b => b.id === c.id));

  // 阶段1：手牌仍有红桃3
  if (hand.some(c => c.id === heart3.id)) {
    // 出3时必须带红桃3
    if (playedBlack3s.length > 0 || playedDiamond3 || playedHeart3) {
      if (!playedHeart3) {
        return {
          valid: false,
          reason: '手牌有红桃3时，出3必须带红桃3',
        };
      }
      // 禁止：单独红桃3+黑3（跳过方块3）
      if (playedHeart3 && playedBlack3s.length > 0 && !playedDiamond3 && hand.some(c => c.id === diamond3.id)) {
        return {
          valid: false,
          reason: '手牌有方块3时，不可跳过方块3单独搭配黑3',
        };
      }
    }
    return { valid: true };
  }

  // 阶段2：红桃3已出完，仅剩方块3+黑3
  if (hand.some(c => c.id === diamond3.id)) {
    if (playedBlack3s.length > 0 || playedDiamond3) {
      if (!playedDiamond3) {
        return {
          valid: false,
          reason: '红桃3已出完，出3时必须带方块3',
        };
      }
    }
    return { valid: true };
  }

  // 阶段3：红3全出完，黑3自由
  return { valid: true };
}

/**
 * 仅持有红桃3的玩家校验
 * 所有出3牌型必须带红桃3，红桃3打尽后才可单出黑3
 */
function checkHeart3OnlyPlay(
  hand: Card[],
  cards: Card[],
  heart3: Card,
  black3s: Card[]
): Red3CheckResult {
  const playedBlack3s = cards.filter(c => black3s.some(b => b.id === c.id));

  // 手牌还有红桃3
  if (hand.some(c => c.id === heart3.id)) {
    if (playedBlack3s.length > 0 || cards.some(c => c.id === heart3.id)) {
      if (!cards.some(c => c.id === heart3.id)) {
        return {
          valid: false,
          reason: '手牌有红桃3时，出3必须带红桃3',
        };
      }
    }
  }

  return { valid: true };
}

/**
 * 仅持有方块3的玩家校验
 * 所有出3牌型必须带方块3，方块3打尽后才可单出黑3
 */
function checkDiamond3OnlyPlay(
  hand: Card[],
  cards: Card[],
  diamond3: Card,
  black3s: Card[]
): Red3CheckResult {
  const playedBlack3s = cards.filter(c => black3s.some(b => b.id === c.id));

  // 手牌还有方块3
  if (hand.some(c => c.id === diamond3.id)) {
    if (playedBlack3s.length > 0 || cards.some(c => c.id === diamond3.id)) {
      if (!cards.some(c => c.id === diamond3.id)) {
        return {
          valid: false,
          reason: '手牌有方块3时，出3必须带方块3',
        };
      }
    }
  }

  return { valid: true };
}

/**
 * 判断玩家打出纯黑色3（身份推理用）
 */
export function isPureBlack3Play(cards: Card[]): boolean {
  const threes = cards.filter(c => c.rank === Rank.Three);
  if (threes.length === 0) return false;
  return threes.every(c => c.suit === Suit.Spade || c.suit === Suit.Club);
}

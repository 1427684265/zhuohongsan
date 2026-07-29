/**
 * 捉红三 - 出牌合法性校验总入口
 */

import type { Card, PatternResult, GameState } from '../../shared/types';
import { CardPattern, Suit, Rank } from '../../shared/types';
import { detectPattern, canBeat } from '../../shared/card-type';
import { checkRed3Rule } from './rules-red3';
import { checkRed5FirstPlay, checkRed5Priority } from './rules-red5';
import { removeCards } from '../../shared/types';

/** 出牌校验结果 */
export interface PlayValidationResult {
  valid: boolean;
  pattern: PatternResult;
  reason?: string;
}

/**
 * 完整出牌校验
 * @param state 当前游戏状态
 * @param seatIndex 出牌玩家座位号
 * @param cards 要打出的牌
 */
export function validatePlay(
  state: GameState,
  seatIndex: number,
  cards: Card[]
): PlayValidationResult {
  const hand = state.hands[seatIndex];
  const invalid: PatternResult = {
    pattern: CardPattern.Invalid,
    mainRank: 0 as Rank,
    isBomb: false,
    bombLevel: 0,
  };

  // 基础校验：牌不能为空
  if (cards.length === 0) {
    return { valid: false, pattern: invalid, reason: '请选择要打出的牌' };
  }

  // 基础校验：所有牌必须在手牌中
  for (const card of cards) {
    if (!hand.some(c => c.id === card.id)) {
      return { valid: false, pattern: invalid, reason: '打出的牌不在手牌中' };
    }
  }

  // 牌型识别
  const pattern = detectPattern(cards, state.heart3IsWild);
  if (pattern.pattern === CardPattern.Invalid) {
    return { valid: false, pattern: invalid, reason: '非法牌型（不支持顺子、连对等）' };
  }

  // 红3强制出牌规则
  const red3Check = checkRed3Rule(hand, cards);
  if (!red3Check.valid) {
    return { valid: false, pattern, reason: red3Check.reason };
  }

  // 红5首轮强制出牌规则
  const isFirstPlay = !state.hasPlayedBefore;
  const red5FirstCheck = checkRed5FirstPlay(hand, cards, isFirstPlay, state.liberated);
  if (!red5FirstCheck.valid) {
    return { valid: false, pattern, reason: red5FirstCheck.reason };
  }

  // 红5优先级规则
  const red5PriorityCheck = checkRed5Priority(hand, cards, state.liberated);
  if (!red5PriorityCheck.valid) {
    return { valid: false, pattern, reason: red5PriorityCheck.reason };
  }

  // 压牌校验（非自由出牌时）
  if (state.lastPlay !== null && state.lastPlay.seatIndex !== seatIndex) {
    if (!canBeat(pattern, state.lastPlay.pattern)) {
      return { valid: false, pattern, reason: '牌型无法压过上家' };
    }
  }

  return { valid: true, pattern };
}

/**
 * 检查玩家是否可以过牌
 * 自由出牌时（上一手是自己或新一轮），不能过牌
 */
export function canPass(state: GameState, seatIndex: number): boolean {
  // 首轮出牌不能过牌
  if (!state.hasPlayedBefore) return false;

  // 自由出牌（上一手是自己）不能过牌
  if (state.lastPlay === null) return false;
  if (state.lastPlay.seatIndex === seatIndex) return false;

  return true;
}

/**
 * 获取玩家必须包含的牌（如首轮强制红5）
 */
export function getMustIncludeCard(state: GameState, seatIndex: number): Card | null {
  const hand = state.hands[seatIndex];

  // 首轮强制红5
  if (!state.hasPlayedBefore && !state.liberated) {
    const heart5 = hand.find(c => c.suit === Suit.Heart && c.rank === Rank.Five);
    if (heart5) return heart5;
  }

  return null;
}

/**
 * 捉红三 - 上供/返供/抗供结算规则
 */

import type { Card, TributeRecord } from '../../shared/types';
import { Rank, Suit, Faction } from '../../shared/types';
import { hasRocket } from '../../shared/card';

/** 供牌结算结果 */
export interface TributeResult {
  /** 是否触发抗供 */
  antiTribute: boolean;
  /** 供牌记录 */
  records: TributeRecord[];
}

/**
 * 检查是否触发抗供
 * 条件：任意一名输家手牌同时持有大王+小王
 */
export function checkAntiTribute(
  hands: Card[][],
  loserSeats: number[]
): boolean {
  for (const seat of loserSeats) {
    if (hasRocket(hands[seat])) {
      return true;
    }
  }
  return false;
}

/**
 * 获取玩家手牌中最大的合规牌（排除红桃3、方块3）
 */
export function getBiggestTributableCard(hand: Card[]): Card | null {
  // 按点数降序排列，排除红桃3和方块3
  const tributable = hand
    .filter(c => !(c.rank === Rank.Three && (c.suit === Suit.Heart || c.suit === Suit.Diamond)))
    .sort((a, b) => b.rank - a.rank);

  return tributable.length > 0 ? tributable[0] : null;
}

/**
 * 获取可以上供的牌列表（排除红桃3、方块3）
 */
export function getTributableCards(hand: Card[]): Card[] {
  return hand
    .filter(c => !(c.rank === Rank.Three && (c.suit === Suit.Heart || c.suit === Suit.Diamond)))
    .sort((a, b) => b.rank - a.rank);
}

/**
 * 2V2 供牌流程计算
 * 1. 两名输家各选一张最大牌上交
 * 2. 赢家按名次先后选贡牌
 * 3. 赢家返供一张牌给对应输家
 */
export function calculate2v2Tribute(
  hands: Card[][],
  rankings: number[],
  factions: Faction[]
): { losers: number[]; winners: number[]; tributeCards: (Card | null)[] } {
  const losers: number[] = [];
  const winners: number[] = [];

  // 根据名次和阵营分出赢家和输家
  for (const seat of rankings) {
    if (factions[seat] === Faction.RedTeam) {
      // 红方是否获胜取决于最终结果
      winners.push(seat);
    } else {
      losers.push(seat);
    }
  }

  // 简化：前两名赢家，后两名输家
  const winnerSeats = rankings.slice(0, 2);
  const loserSeats = rankings.slice(2);

  const tributeCards = loserSeats.map(seat => getBiggestTributableCard(hands[seat]));

  return {
    losers: loserSeats,
    winners: winnerSeats,
    tributeCards,
  };
}

/**
 * 独红对局供牌计算
 */
export function calculateSoloTribute(
  hands: Card[][],
  rankings: number[],
  soloSeat: number,
  soloWon: boolean
): { fromSeats: number[]; toSeats: number[]; tributeCards: (Card | null)[] } {
  if (soloWon) {
    // 独红胜利：所有对手各上交一张最大牌给独红
    const opponents = rankings.filter(s => s !== soloSeat);
    const tributeCards = opponents.map(seat => getBiggestTributableCard(hands[seat]));
    return {
      fromSeats: opponents,
      toSeats: opponents.map(() => soloSeat),
      tributeCards,
    };
  } else {
    // 独红落败：独红向所有对手各上交一张最大牌
    const opponents = rankings.filter(s => s !== soloSeat);
    const tributeCards = opponents.map(() => getBiggestTributableCard(hands[soloSeat]));
    return {
      fromSeats: opponents.map(() => soloSeat),
      toSeats: opponents,
      tributeCards,
    };
  }
}

/**
 * 检查牌是否可以用于上供/返供
 * 禁止使用红桃3、方块3
 */
export function isTributable(card: Card): boolean {
  if (card.rank === Rank.Three) {
    if (card.suit === Suit.Heart || card.suit === Suit.Diamond) {
      return false;
    }
  }
  return true;
}

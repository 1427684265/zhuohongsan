/**
 * 捉红三 - 阵营判定系统
 */

import type { Card } from '../../shared/types';
import { Faction, Suit, Rank } from '../../shared/types';
import { findHeart3, findDiamond3 } from '../../shared/card';

/** 阵营判定结果 */
export interface FactionResult {
  factions: Faction[];
  /** 是否为独红对局 */
  isSolo: boolean;
  /** 独红玩家座位号（-1 表示非独红） */
  soloSeat: number;
  /** 红桃3持有者座位号（-1 表示无人持有） */
  heart3Seat: number;
  /** 方块3持有者座位号（-1 表示无人持有） */
  diamond3Seat: number;
}

/**
 * 根据所有玩家手牌判定阵营
 */
export function determineFactions(hands: Card[][]): FactionResult {
  const playerCount = hands.length;
  const factions: Faction[] = new Array(playerCount).fill(Faction.BlackTeam);

  let heart3Seat = -1;
  let diamond3Seat = -1;

  // 找出红桃3和方块3的持有者
  for (let i = 0; i < playerCount; i++) {
    if (findHeart3(hands[i])) {
      heart3Seat = i;
    }
    if (findDiamond3(hands[i])) {
      diamond3Seat = i;
    }
  }

  // 情况1：独红 - 同一玩家持有红桃3+方块3
  if (heart3Seat >= 0 && heart3Seat === diamond3Seat) {
    factions[heart3Seat] = Faction.RedSolo;
    return {
      factions,
      isSolo: true,
      soloSeat: heart3Seat,
      heart3Seat,
      diamond3Seat,
    };
  }

  // 情况2：2V2 - 红桃3和方块3分属不同玩家
  if (heart3Seat >= 0 && diamond3Seat >= 0) {
    factions[heart3Seat] = Faction.RedTeam;
    factions[diamond3Seat] = Faction.RedTeam;
    return {
      factions,
      isSolo: false,
      soloSeat: -1,
      heart3Seat,
      diamond3Seat,
    };
  }

  // 情况3：只有一张红3被发到（不应该出现，54张牌必然两张红3都在）
  // 但为健壮性处理：持有者为红方
  if (heart3Seat >= 0) {
    factions[heart3Seat] = Faction.RedTeam;
    return { factions, isSolo: false, soloSeat: -1, heart3Seat, diamond3Seat: -1 };
  }
  if (diamond3Seat >= 0) {
    factions[diamond3Seat] = Faction.RedTeam;
    return { factions, isSolo: false, soloSeat: -1, heart3Seat: -1, diamond3Seat };
  }

  // 不应到达这里
  return { factions, isSolo: false, soloSeat: -1, heart3Seat: -1, diamond3Seat: -1 };
}

/**
 * 根据出牌推理身份
 * 规则：打出纯黑色3 → 该玩家无红桃3、无方块3 → 黑方
 */
export function inferFactionFromPlay(
  seatIndex: number,
  cards: Card[],
  currentFactions: Faction[]
): Faction | null {
  // 检查是否打出了纯黑色3
  const hasOnlyBlack3 = cards.some(c =>
    c.rank === Rank.Three &&
    (c.suit === Suit.Spade || c.suit === Suit.Club)
  );

  // 检查是否打出了红色3
  const hasRed3 = cards.some(c =>
    c.rank === Rank.Three &&
    (c.suit === Suit.Heart || c.suit === Suit.Diamond)
  );

  // 只有纯黑色3被打出（没有红色3），说明该玩家无红3 → 黑方
  if (hasOnlyBlack3 && !hasRed3) {
    return Faction.BlackTeam;
  }

  return null; // 无法确定
}

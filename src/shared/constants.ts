/**
 * 捉红三 - 全局常量
 */

/** 最少玩家数 */
export const MIN_PLAYERS = 1;

/** 最多玩家数 */
export const MAX_PLAYERS = 4;

/** 牌库总数 */
export const DECK_SIZE = 54;

/** 炸弹牌力等级（用于跨牌型比较） */
export const BOMB_LEVEL = {
  NONE: 0,
  BOMB3: 1,
  BOMB4: 2,
  SUPER_BOMB: 3,
  ROCKET: 4,
} as const;

/** 炸弹同级别内的点数大小（从大到小） */
export const BOMB_RANK_ORDER = [
  // 4 > 3 > 2 > A > K > Q > J > 10 > 9 > 8 > 7 > 6 > 5
  17, // Rank.Four = 17
  16, // Rank.Three = 16
  15, // Rank.Two = 15
  14, // Rank.Ace = 14
  13, // Rank.King = 13
  12, // Rank.Queen = 12
  11, // Rank.Jack = 11
  10, // Rank.Ten = 10
  9,  // Rank.Nine = 9
  8,  // Rank.Eight = 8
  7,  // Rank.Seven = 7
  6,  // Rank.Six = 6
  5,  // Rank.Five = 5
];

/** 单张牌力大小（从大到小） */
export const SINGLE_RANK_ORDER = [
  19, // BigJoker
  18, // SmallJoker
  17, // Four (4是特殊高点数)
  16, // Three
  15, // Two
  14, // Ace
  13, // King
  12, // Queen
  11, // Jack
  10, // Ten
  9,  // Nine
  8,  // Eight
  7,  // Seven
  6,  // Six
  5,  // Five
];

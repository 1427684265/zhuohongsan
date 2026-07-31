/**
 * 捉红三 - 牌型识别器
 * 识别出牌组合的牌型（单张/对子/三张/炸弹/王炸等）
 */

import { Card, CardPattern, PatternResult, Rank, Suit } from './types';

/**
 * 识别一组牌的牌型
 * @param cards 要打出的牌
 * @param heart3IsWild 红桃3是否已万能化（爆3后）
 */
export function detectPattern(cards: Card[], heart3IsWild: boolean = false): PatternResult {
  if (cards.length === 0) {
    return invalid();
  }

  // 单张：爆3后的红桃3单出仍按3计点；只有配其它牌时才充当万能牌。
  if (cards.length === 1) {
    return {
      pattern: CardPattern.Single,
      mainRank: cards[0].rank,
      isBomb: false,
      bombLevel: 0,
    };
  }

  // 王炸：大小王
  if (cards.length === 2 && isRocket(cards)) {
    return {
      pattern: CardPattern.Rocket,
      mainRank: Rank.BigJoker,
      isBomb: true,
      bombLevel: 4,
    };
  }

  // 5张4超级炸弹（万能红桃3 + 4张4）优先识别。
  if (cards.length === 5 && heart3IsWild) {
    const isSuperBomb = isSuperBombCards(cards, heart3IsWild);
    if (isSuperBomb) {
      return {
        pattern: CardPattern.SuperBomb,
        mainRank: Rank.Four,
        isBomb: true,
        bombLevel: 3,
      };
    }
  }

  // 爆3后，红桃3是“万能牌”：
  // - 跟普通3一起出时，应当能当作3（例如 ♥3+♦3+♣3 = 三张3/小炸弹）
  // - 跟4或其它同点数牌一起出时，也可补成该点数
  // - 单独出红桃3时沿用原先语义，按4计算牌力
  const wildCards = heart3IsWild
    ? cards.filter(c => c.suit === Suit.Heart && c.rank === Rank.Three)
    : [];
  const fixedRanks = cards
    .filter(c => !wildCards.some(w => w.id === c.id))
    .map(c => c.rank);

  const firstRank = wildCards.length > 0
    ? (fixedRanks[0] ?? cards[0].rank)
    : cards[0].rank;
  const allSameRank = fixedRanks.every(r => r === firstRank);

  if (!allSameRank) {
    return invalid();
  }

  // 对子
  if (cards.length === 2) {
    return {
      pattern: CardPattern.Pair,
      mainRank: firstRank,
      isBomb: false,
      bombLevel: 0,
    };
  }

  // 三张
  if (cards.length === 3) {
    return {
      pattern: CardPattern.Triple,
      mainRank: firstRank,
      isBomb: true,  // 三张也算小炸弹
      bombLevel: 1,
    };
  }

  // 4张炸弹
  if (cards.length === 4) {
    return {
      pattern: CardPattern.Bomb4,
      mainRank: firstRank,
      isBomb: true,
      bombLevel: 2,
    };
  }

  // 不支持的牌型（顺子、连对等）
  return invalid();
}

/** 无效牌型 */
function invalid(): PatternResult {
  return {
    pattern: CardPattern.Invalid,
    mainRank: 0 as Rank,
    isBomb: false,
    bombLevel: 0,
  };
}

/**
 * 获取牌的有效点数
 * 万能红桃3视为4
 */
export function getEffectiveRank(card: Card, heart3IsWild: boolean): Rank {
  if (heart3IsWild && card.suit === Suit.Heart && card.rank === Rank.Three) {
    return Rank.Four; // 万能替代4
  }
  return card.rank;
}

/** 判断是否为王炸 */
function isRocket(cards: Card[]): boolean {
  if (cards.length !== 2) return false;
  const ranks = cards.map(c => c.rank).sort();
  return ranks[0] === Rank.SmallJoker && ranks[1] === Rank.BigJoker;
}

/**
 * 判断是否为5张4超级炸弹
 * 条件：4张真实4 + 1张万能红桃3（已万能化）
 */
function isSuperBombCards(cards: Card[], heart3IsWild: boolean): boolean {
  if (!heart3IsWild || cards.length !== 5) return false;

  let realFours = 0;
  let wildHeart3 = 0;

  for (const card of cards) {
    if (card.suit === Suit.Heart && card.rank === Rank.Three) {
      wildHeart3++;
    } else if (card.rank === Rank.Four) {
      realFours++;
    } else {
      return false;
    }
  }

  // 必须有且仅有1张万能红桃3 + 4张真实4
  return wildHeart3 === 1 && realFours === 4;
}

/**
 * 从手牌中找出所有可能的合法出牌组合（AI 用）
 * @param hand 手牌
 * @param lastPattern 上一轮出牌的牌型（null表示自由出牌）
 * @param heart3IsWild 红桃3是否已万能化
 */
export function findValidPlays(
  hand: Card[],
  lastPattern: PatternResult | null,
  heart3IsWild: boolean
): Card[][] {
  const plays: Card[][] = [];

  if (lastPattern === null) {
    // 自由出牌：找出所有可能的牌型
    plays.push(...findAllFreePlays(hand, heart3IsWild));
  } else {
    // 压牌：找出能压过上一手的所有牌型
    plays.push(...findAllBeatPlays(hand, lastPattern, heart3IsWild));
  }

  return plays;
}

/** 找出所有自由出牌组合 */
function findAllFreePlays(hand: Card[], heart3IsWild: boolean): Card[][] {
  const plays: Card[][] = [];
  const rankGroups = groupByRank(hand, heart3IsWild);

  for (const [_, cards] of rankGroups) {
    // 单张
    for (const card of cards) {
      plays.push([card]);
    }
    // 对子
    if (cards.length >= 2) {
      plays.push(cards.slice(0, 2));
    }
    // 三张
    if (cards.length >= 3) {
      plays.push(cards.slice(0, 3));
    }
    // 4张炸弹
    if (cards.length >= 4) {
      plays.push(cards.slice(0, 4));
    }
  }

  // 王炸
  const jokers = hand.filter(c => c.suit === Suit.Joker);
  if (jokers.length === 2) {
    plays.push(jokers);
  }

  // 超级炸弹
  if (heart3IsWild) {
    const heart3 = hand.find(c => c.suit === Suit.Heart && c.rank === Rank.Three);
    const fours = hand.filter(c => c.rank === Rank.Four);
    if (heart3 && fours.length === 4) {
      plays.push([heart3, ...fours]);
    }
  }

  return plays;
}

/** 找出所有能压过指定牌型的组合 */
function findAllBeatPlays(
  hand: Card[],
  lastPattern: PatternResult,
  heart3IsWild: boolean
): Card[][] {
  const plays: Card[][] = [];
  const rankGroups = groupByRank(hand, heart3IsWild);

  // 同牌型压牌
  for (const [_, cards] of rankGroups) {
    const targetLen = getPatternCardCount(lastPattern.pattern);
    if (targetLen <= 0) continue;

    if (cards.length >= targetLen) {
      const play = cards.slice(0, targetLen);
      const pattern = detectPattern(play, heart3IsWild);
      if (canBeat(pattern, lastPattern)) {
        plays.push(play);
      }
    }
  }

  // 用更大的炸弹压
  if (lastPattern.isBomb) {
    // 找所有更大炸弹
    for (const [_, cards] of rankGroups) {
      for (const bombSize of [3, 4]) {
        if (cards.length >= bombSize) {
          const play = cards.slice(0, bombSize);
          const pattern = detectPattern(play, heart3IsWild);
          if (pattern.isBomb && canBeat(pattern, lastPattern)) {
            plays.push(play);
          }
        }
      }
    }
  }

  // 王炸压一切
  const jokers = hand.filter(c => c.suit === Suit.Joker);
  if (jokers.length === 2) {
    plays.push(jokers);
  }

  // 超级炸弹
  if (heart3IsWild) {
    const heart3 = hand.find(c => c.suit === Suit.Heart && c.rank === Rank.Three);
    const fours = hand.filter(c => c.rank === Rank.Four);
    if (heart3 && fours.length === 4) {
      const superBomb = [heart3, ...fours];
      const pattern = detectPattern(superBomb, true);
      if (canBeat(pattern, lastPattern)) {
        plays.push(superBomb);
      }
    }
  }

  return plays;
}

/** 按有效点数分组 */
function groupByRank(hand: Card[], heart3IsWild: boolean): Map<number, Card[]> {
  const groups = new Map<number, Card[]>();
  for (const card of hand) {
    const rank = getEffectiveRank(card, heart3IsWild);
    if (!groups.has(rank)) {
      groups.set(rank, []);
    }
    groups.get(rank)!.push(card);
  }
  // 每组按花色排序（红桃优先）
  for (const [rank, cards] of groups) {
    cards.sort((a, b) => a.suit.localeCompare(b.suit));
  }
  return groups;
}

/** 获取牌型对应的牌数 */
function getPatternCardCount(pattern: CardPattern): number {
  switch (pattern) {
    case CardPattern.Single: return 1;
    case CardPattern.Pair: return 2;
    case CardPattern.Triple:
    case CardPattern.Bomb3: return 3;
    case CardPattern.Bomb4: return 4;
    case CardPattern.SuperBomb: return 5;
    case CardPattern.Rocket: return 2;
    default: return 0;
  }
}

/**
 * 判断 pattern1 能否压过 pattern2
 */
export function canBeat(pattern1: PatternResult, pattern2: PatternResult): boolean {
  // 非法牌型不能压任何牌
  if (pattern1.pattern === CardPattern.Invalid) return false;
  if (pattern2.pattern === CardPattern.Invalid) return true;

  // 王炸最大
  if (pattern1.pattern === CardPattern.Rocket) return true;
  if (pattern2.pattern === CardPattern.Rocket) return false;

  // 炸弹等级比较
  if (pattern1.bombLevel > pattern2.bombLevel) return true;
  if (pattern1.bombLevel < pattern2.bombLevel) return false;

  // 同等级炸弹：比点数
  if (pattern1.isBomb && pattern2.isBomb) {
    return pattern1.mainRank > pattern2.mainRank;
  }

  // 非炸弹：必须同牌型、同数量，比点数
  if (pattern1.pattern !== pattern2.pattern) return false;

  return pattern1.mainRank > pattern2.mainRank;
}

/**
 * 捉红三 - 牌库 & 发牌系统
 */

import { Card, Suit, Rank, removeCards } from './types';

/** 创建完整的 54 张牌库 */
export function createDeck(): Card[] {
  const cards: Card[] = [];
  let id = 0;

  // 普通牌：4花色 × 13点数（2-A）
  const suits = [Suit.Spade, Suit.Heart, Suit.Diamond, Suit.Club];
  const ranks = [
    Rank.Two, Rank.Three, Rank.Four, Rank.Five, Rank.Six,
    Rank.Seven, Rank.Eight, Rank.Nine, Rank.Ten,
    Rank.Jack, Rank.Queen, Rank.King, Rank.Ace,
  ];

  for (const suit of suits) {
    for (const rank of ranks) {
      cards.push({ suit, rank, id: id++ });
    }
  }

  // 大小王
  cards.push({ suit: Suit.Joker, rank: Rank.SmallJoker, id: id++ }); // 52: 小王
  cards.push({ suit: Suit.Joker, rank: Rank.BigJoker, id: id++ });   // 53: 大王

  return cards;
}

/** Fisher-Yates 洗牌 */
export function shuffleDeck(deck: Card[]): Card[] {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/**
 * 发牌：54张均分给 playerCount 名玩家
 * 如果有余数，前面的玩家多拿一张（保证全部分完）
 */
export function dealCards(playerCount: number): Card[][] {
  if (playerCount < 1 || playerCount > 4) {
    throw new Error(`不支持的玩家数量: ${playerCount}，需要 1-4 人`);
  }

  const deck = shuffleDeck(createDeck());
  const hands: Card[][] = Array.from({ length: playerCount }, () => []);

  for (let i = 0; i < deck.length; i++) {
    hands[i % playerCount].push(deck[i]);
  }

  // 每个玩家手牌排序（按点数降序，方便查看）
  for (const hand of hands) {
    sortHand(hand);
  }

  return hands;
}

/** 手牌排序：按点数降序，同点数按花色 */
export function sortHand(hand: Card[]): void {
  hand.sort((a, b) => {
    if (a.rank !== b.rank) return b.rank - a.rank;
    return a.suit.localeCompare(b.suit);
  });
}

/** 解放红5：从所有玩家手牌中移除所有花色的5 */
export function liberateFives(hands: Card[][]): { removedCards: Card[]; newHands: Card[][] } {
  const fiveRanks = [Rank.Five];
  const removedCards: Card[] = [];

  const newHands = hands.map(hand => {
    const fives = hand.filter(c => fiveRanks.includes(c.rank));
    removedCards.push(...fives);
    return removeCards(hand, fives);
  });

  return { removedCards, newHands };
}

/** 查找手牌中的红桃3 */
export function findHeart3(hand: Card[]): Card | undefined {
  return hand.find(c => c.suit === Suit.Heart && c.rank === Rank.Three);
}

/** 查找手牌中的方块3 */
export function findDiamond3(hand: Card[]): Card | undefined {
  return hand.find(c => c.suit === Suit.Diamond && c.rank === Rank.Three);
}

/** 查找手牌中的红桃5 */
export function findHeart5(hand: Card[]): Card | undefined {
  return hand.find(c => c.suit === Suit.Heart && c.rank === Rank.Five);
}

/** 查找手牌中的所有5 */
export function findAllFives(hand: Card[]): Card[] {
  return hand.filter(c => c.rank === Rank.Five);
}

/** 查找手牌中的所有红色3（红桃3+方块3） */
export function findRedThrees(hand: Card[]): Card[] {
  return hand.filter(c =>
    c.rank === Rank.Three && (c.suit === Suit.Heart || c.suit === Suit.Diamond)
  );
}

/** 查找手牌中的所有3 */
export function findAllThrees(hand: Card[]): Card[] {
  return hand.filter(c => c.rank === Rank.Three);
}

/** 判断玩家是否持有完整王炸（大王+小王） */
export function hasRocket(hand: Card[]): boolean {
  return hand.some(c => c.rank === Rank.BigJoker) &&
         hand.some(c => c.rank === Rank.SmallJoker);
}

/** 获取牌的显示文本 */
export function cardToString(card: Card): string {
  if (card.suit === Suit.Joker) {
    return card.rank === Rank.BigJoker ? '大王' : '小王';
  }
  const suitMap: Record<string, string> = {
    [Suit.Spade]: '♠', [Suit.Heart]: '♥',
    [Suit.Diamond]: '♦', [Suit.Club]: '♣',
  };
  const rankMap: Record<number, string> = {
    [Rank.Two]: '2', [Rank.Three]: '3', [Rank.Four]: '4',
    [Rank.Five]: '5', [Rank.Six]: '6', [Rank.Seven]: '7',
    [Rank.Eight]: '8', [Rank.Nine]: '9', [Rank.Ten]: '10',
    [Rank.Jack]: 'J', [Rank.Queen]: 'Q', [Rank.King]: 'K',
    [Rank.Ace]: 'A',
  };
  return `${suitMap[card.suit]}${rankMap[card.rank]}`;
}

/** 打印手牌（调试用） */
export function handToString(hand: Card[]): string {
  return hand.map(cardToString).join(' ');
}

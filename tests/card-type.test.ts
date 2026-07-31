/**
 * 捉红三 - 牌型识别测试
 */

import { describe, it, expect } from 'vitest';
import { detectPattern, canBeat } from '../src/shared/card-type';
import { CardPattern, Suit, Rank } from '../src/shared/types';
import type { Card } from '../src/shared/types';

// 辅助函数：快速创建牌
function makeCard(suit: Suit, rank: Rank, id: number = 0): Card {
  return { suit, rank, id };
}

describe('detectPattern', () => {
  it('识别单张', () => {
    const cards = [makeCard(Suit.Heart, Rank.Ace, 1)];
    const result = detectPattern(cards);
    expect(result.pattern).toBe(CardPattern.Single);
    expect(result.mainRank).toBe(Rank.Ace);
    expect(result.isBomb).toBe(false);
  });

  it('识别对子', () => {
    const cards = [
      makeCard(Suit.Heart, Rank.King, 1),
      makeCard(Suit.Spade, Rank.King, 2),
    ];
    const result = detectPattern(cards);
    expect(result.pattern).toBe(CardPattern.Pair);
    expect(result.mainRank).toBe(Rank.King);
  });

  it('识别三张（小炸弹）', () => {
    const cards = [
      makeCard(Suit.Heart, Rank.Queen, 1),
      makeCard(Suit.Spade, Rank.Queen, 2),
      makeCard(Suit.Club, Rank.Queen, 3),
    ];
    const result = detectPattern(cards);
    expect(result.pattern).toBe(CardPattern.Triple);
    expect(result.isBomb).toBe(true);
    expect(result.bombLevel).toBe(1);
  });

  it('识别4张炸弹', () => {
    const cards = [
      makeCard(Suit.Heart, Rank.Ace, 1),
      makeCard(Suit.Spade, Rank.Ace, 2),
      makeCard(Suit.Club, Rank.Ace, 3),
      makeCard(Suit.Diamond, Rank.Ace, 4),
    ];
    const result = detectPattern(cards);
    expect(result.pattern).toBe(CardPattern.Bomb4);
    expect(result.isBomb).toBe(true);
    expect(result.bombLevel).toBe(2);
  });

  it('识别王炸', () => {
    const cards = [
      makeCard(Suit.Joker, Rank.SmallJoker, 52),
      makeCard(Suit.Joker, Rank.BigJoker, 53),
    ];
    const result = detectPattern(cards);
    expect(result.pattern).toBe(CardPattern.Rocket);
    expect(result.isBomb).toBe(true);
    expect(result.bombLevel).toBe(4);
  });

  it('非法牌型：不同点数的牌', () => {
    const cards = [
      makeCard(Suit.Heart, Rank.Ace, 1),
      makeCard(Suit.Spade, Rank.King, 2),
    ];
    const result = detectPattern(cards);
    expect(result.pattern).toBe(CardPattern.Invalid);
  });

  it('非法牌型：顺子（不允许）', () => {
    const cards = [
      makeCard(Suit.Heart, Rank.Five, 1),
      makeCard(Suit.Spade, Rank.Six, 2),
      makeCard(Suit.Club, Rank.Seven, 3),
    ];
    const result = detectPattern(cards);
    expect(result.pattern).toBe(CardPattern.Invalid);
  });

  it('识别超级炸弹（万能红桃3 + 4张4）', () => {
    const cards = [
      makeCard(Suit.Heart, Rank.Three, 10), // 万能红桃3
      makeCard(Suit.Heart, Rank.Four, 20),
      makeCard(Suit.Spade, Rank.Four, 21),
      makeCard(Suit.Club, Rank.Four, 22),
      makeCard(Suit.Diamond, Rank.Four, 23),
    ];
    const result = detectPattern(cards, true); // heart3IsWild = true
    expect(result.pattern).toBe(CardPattern.SuperBomb);
    expect(result.isBomb).toBe(true);
    expect(result.bombLevel).toBe(3);
  });

  it('万能化未开启时不能识别超级炸弹', () => {
    const cards = [
      makeCard(Suit.Heart, Rank.Three, 10),
      makeCard(Suit.Heart, Rank.Four, 20),
      makeCard(Suit.Spade, Rank.Four, 21),
      makeCard(Suit.Club, Rank.Four, 22),
      makeCard(Suit.Diamond, Rank.Four, 23),
    ];
    const result = detectPattern(cards, false);
    expect(result.pattern).toBe(CardPattern.Invalid);
  });

  it('爆3后红桃3可以跟其它3组成三张3', () => {
    const cards = [
      makeCard(Suit.Club, Rank.Three, 1),
      makeCard(Suit.Diamond, Rank.Three, 2),
      makeCard(Suit.Heart, Rank.Three, 3), // 爆3后的万能红桃3，此处按3使用
    ];
    const result = detectPattern(cards, true);
    expect(result.pattern).toBe(CardPattern.Triple);
    expect(result.mainRank).toBe(Rank.Three);
    expect(result.isBomb).toBe(true);
  });

  it('爆3后红桃3也可以补成其它同点数牌型', () => {
    const cards = [
      makeCard(Suit.Heart, Rank.Three, 3),
      makeCard(Suit.Heart, Rank.Four, 4),
      makeCard(Suit.Spade, Rank.Four, 5),
    ];
    const result = detectPattern(cards, true);
    expect(result.pattern).toBe(CardPattern.Triple);
    expect(result.mainRank).toBe(Rank.Four);
  });

  it('爆3后单出红桃3仍按3计点，单张4可以压过', () => {
    const wildHeart3 = detectPattern([makeCard(Suit.Heart, Rank.Three, 3)], true);
    const realFour = detectPattern([makeCard(Suit.Spade, Rank.Four, 4)], true);
    expect(wildHeart3.pattern).toBe(CardPattern.Single);
    expect(wildHeart3.mainRank).toBe(Rank.Three);
    expect(canBeat(realFour, wildHeart3)).toBe(true);
  });
});

describe('canBeat', () => {
  it('大单张压小单张', () => {
    const big = detectPattern([makeCard(Suit.Heart, Rank.Ace, 1)]);
    const small = detectPattern([makeCard(Suit.Spade, Rank.King, 2)]);
    expect(canBeat(big, small)).toBe(true);
    expect(canBeat(small, big)).toBe(false);
  });

  it('同点数单张不能互压', () => {
    const a = detectPattern([makeCard(Suit.Heart, Rank.Ace, 1)]);
    const b = detectPattern([makeCard(Suit.Spade, Rank.Ace, 2)]);
    expect(canBeat(a, b)).toBe(false);
  });

  it('王炸压一切', () => {
    const rocket = detectPattern([
      makeCard(Suit.Joker, Rank.SmallJoker, 52),
      makeCard(Suit.Joker, Rank.BigJoker, 53),
    ]);
    const bomb4 = detectPattern([
      makeCard(Suit.Heart, Rank.Ace, 1),
      makeCard(Suit.Spade, Rank.Ace, 2),
      makeCard(Suit.Club, Rank.Ace, 3),
      makeCard(Suit.Diamond, Rank.Ace, 4),
    ]);
    expect(canBeat(rocket, bomb4)).toBe(true);
    expect(canBeat(bomb4, rocket)).toBe(false);
  });

  it('4张炸弹压3张炸弹', () => {
    const bomb4 = detectPattern([
      makeCard(Suit.Heart, Rank.Six, 1),
      makeCard(Suit.Spade, Rank.Six, 2),
      makeCard(Suit.Club, Rank.Six, 3),
      makeCard(Suit.Diamond, Rank.Six, 4),
    ]);
    const bomb3 = detectPattern([
      makeCard(Suit.Heart, Rank.Ace, 5),
      makeCard(Suit.Spade, Rank.Ace, 6),
      makeCard(Suit.Club, Rank.Ace, 7),
    ]);
    expect(canBeat(bomb4, bomb3)).toBe(true);
    expect(canBeat(bomb3, bomb4)).toBe(false);
  });

  it('同级别炸弹比点数', () => {
    const bigBomb = detectPattern([
      makeCard(Suit.Heart, Rank.Ace, 1),
      makeCard(Suit.Spade, Rank.Ace, 2),
      makeCard(Suit.Club, Rank.Ace, 3),
      makeCard(Suit.Diamond, Rank.Ace, 4),
    ]);
    const smallBomb = detectPattern([
      makeCard(Suit.Heart, Rank.King, 5),
      makeCard(Suit.Spade, Rank.King, 6),
      makeCard(Suit.Club, Rank.King, 7),
      makeCard(Suit.Diamond, Rank.King, 8),
    ]);
    expect(canBeat(bigBomb, smallBomb)).toBe(true);
    expect(canBeat(smallBomb, bigBomb)).toBe(false);
  });

  it('不同牌型非炸弹不能互压', () => {
    const single = detectPattern([makeCard(Suit.Heart, Rank.Ace, 1)]);
    const pair = detectPattern([
      makeCard(Suit.Spade, Rank.King, 2),
      makeCard(Suit.Club, Rank.King, 3),
    ]);
    expect(canBeat(single, pair)).toBe(false);
    expect(canBeat(pair, single)).toBe(false);
  });

  it('超级炸弹压4张炸弹', () => {
    const superBomb: any = {
      pattern: CardPattern.SuperBomb,
      mainRank: Rank.Four,
      isBomb: true,
      bombLevel: 3,
    };
    const bomb4 = detectPattern([
      makeCard(Suit.Heart, Rank.Ace, 1),
      makeCard(Suit.Spade, Rank.Ace, 2),
      makeCard(Suit.Club, Rank.Ace, 3),
      makeCard(Suit.Diamond, Rank.Ace, 4),
    ]);
    expect(canBeat(superBomb, bomb4)).toBe(true);
    expect(canBeat(bomb4, superBomb)).toBe(false);
  });
});

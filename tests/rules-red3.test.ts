/**
 * 捉红三 - 红3规则测试
 */

import { describe, it, expect } from 'vitest';
import { checkRed3Rule, isPureBlack3Play } from '../src/server/game/rules-red3';
import { Suit, Rank } from '../src/shared/types';
import type { Card } from '../src/shared/types';

function c(suit: Suit, rank: Rank, id: number): Card {
  return { suit, rank, id };
}

describe('checkRed3Rule', () => {
  describe('独红玩家（红桃3+方块3+黑3）', () => {
    const heart3 = c(Suit.Heart, Rank.Three, 1);
    const diamond3 = c(Suit.Diamond, Rank.Three, 2);
    const black3a = c(Suit.Spade, Rank.Three, 3);
    const black3b = c(Suit.Club, Rank.Three, 4);
    const otherCard = c(Suit.Heart, Rank.Ace, 5);

    const hand = [heart3, diamond3, black3a, black3b, otherCard];

    it('单独出红桃3 - 合法', () => {
      const result = checkRed3Rule(hand, [heart3]);
      expect(result.valid).toBe(true);
    });

    it('红桃3+方块3 - 合法', () => {
      const result = checkRed3Rule(hand, [heart3, diamond3]);
      expect(result.valid).toBe(true);
    });

    it('红桃3+方块3+黑3 - 合法', () => {
      const result = checkRed3Rule(hand, [heart3, diamond3, black3a]);
      expect(result.valid).toBe(true);
    });

    it('单独红桃3+黑3（跳过方块3）- 非法', () => {
      const result = checkRed3Rule(hand, [heart3, black3a]);
      expect(result.valid).toBe(false);
    });

    it('单独出黑3（有红3时）- 非法', () => {
      const result = checkRed3Rule(hand, [black3a]);
      expect(result.valid).toBe(false);
    });

    it('出非3的牌 - 不受限制', () => {
      const result = checkRed3Rule(hand, [otherCard]);
      expect(result.valid).toBe(true);
    });
  });

  describe('独红玩家阶段2（红桃3已出完，剩方块3+黑3）', () => {
    const diamond3 = c(Suit.Diamond, Rank.Three, 2);
    const black3a = c(Suit.Spade, Rank.Three, 3);
    const otherCard = c(Suit.Heart, Rank.Ace, 5);

    const hand = [diamond3, black3a, otherCard];

    it('方块3+黑3 - 合法', () => {
      const result = checkRed3Rule(hand, [diamond3, black3a]);
      expect(result.valid).toBe(true);
    });

    it('单独方块3 - 合法', () => {
      const result = checkRed3Rule(hand, [diamond3]);
      expect(result.valid).toBe(true);
    });

    it('单独黑3（有方块3时）- 非法', () => {
      const result = checkRed3Rule(hand, [black3a]);
      expect(result.valid).toBe(false);
    });
  });

  describe('独红玩家阶段3（红3全出完，黑3自由）', () => {
    const black3a = c(Suit.Spade, Rank.Three, 3);
    const black3b = c(Suit.Club, Rank.Three, 4);
    const otherCard = c(Suit.Heart, Rank.Ace, 5);

    const hand = [black3a, black3b, otherCard];

    it('单独黑3 - 合法（自由出）', () => {
      const result = checkRed3Rule(hand, [black3a]);
      expect(result.valid).toBe(true);
    });

    it('两个黑3 - 合法', () => {
      const result = checkRed3Rule(hand, [black3a, black3b]);
      expect(result.valid).toBe(true);
    });
  });

  describe('黑方玩家', () => {
    const black3a = c(Suit.Spade, Rank.Three, 3);
    const otherCard = c(Suit.Heart, Rank.Ace, 5);

    const hand = [black3a, otherCard];

    it('黑方出黑3 - 无限制', () => {
      const result = checkRed3Rule(hand, [black3a]);
      expect(result.valid).toBe(true);
    });
  });
});

describe('isPureBlack3Play', () => {
  it('打出纯黑色3', () => {
    const cards = [c(Suit.Spade, Rank.Three, 1)];
    expect(isPureBlack3Play(cards)).toBe(true);
  });

  it('打出红桃3不是纯黑3', () => {
    const cards = [c(Suit.Heart, Rank.Three, 1)];
    expect(isPureBlack3Play(cards)).toBe(false);
  });

  it('混合出牌不是纯黑3', () => {
    const cards = [
      c(Suit.Spade, Rank.Three, 1),
      c(Suit.Heart, Rank.Three, 2),
    ];
    expect(isPureBlack3Play(cards)).toBe(false);
  });
});

/**
 * 捉红三 - 红5规则 + 胜负判定 + 供牌测试
 */

import { describe, it, expect } from 'vitest';
import { canLiberate, checkRed5FirstPlay, checkRed5Priority } from '../src/server/game/rules-red5';
import { judge2v2Result, judgeSoloResult } from '../src/server/game/rules-win';
import { checkAntiTribute, getBiggestTributableCard, isTributable } from '../src/server/game/rules-tribute';
import { canBomb3, isSuperBombValid } from '../src/server/game/rules-bomb';
import { Suit, Rank, Faction } from '../src/shared/types';
import type { Card } from '../src/shared/types';

function c(suit: Suit, rank: Rank, id: number): Card {
  return { suit, rank, id };
}

describe('红5解放规则', () => {
  it('持有红桃5可以解放', () => {
    const hand = [c(Suit.Heart, Rank.Five, 1), c(Suit.Spade, Rank.Ace, 2)];
    expect(canLiberate(hand)).toBe(true);
  });

  it('没有红桃5不能解放', () => {
    const hand = [c(Suit.Diamond, Rank.Five, 1), c(Suit.Spade, Rank.Ace, 2)];
    expect(canLiberate(hand)).toBe(false);
  });

  it('首轮不出红5被拒绝', () => {
    const hand = [c(Suit.Heart, Rank.Five, 1), c(Suit.Spade, Rank.Ace, 2)];
    const play = [c(Suit.Spade, Rank.Ace, 2)];
    const result = checkRed5FirstPlay(hand, play, true, false);
    expect(result.valid).toBe(false);
  });

  it('首轮出红5通过', () => {
    const hand = [c(Suit.Heart, Rank.Five, 1), c(Suit.Spade, Rank.Ace, 2)];
    const play = [c(Suit.Heart, Rank.Five, 1)];
    const result = checkRed5FirstPlay(hand, play, true, false);
    expect(result.valid).toBe(true);
  });

  it('解放后首轮不需要红5', () => {
    const hand = [c(Suit.Spade, Rank.Ace, 2)];
    const play = [c(Suit.Spade, Rank.Ace, 2)];
    const result = checkRed5FirstPlay(hand, play, true, true);
    expect(result.valid).toBe(true);
  });
});

describe('红5优先级规则', () => {
  it('有红桃5时出方块5被拒绝', () => {
    const hand = [c(Suit.Heart, Rank.Five, 1), c(Suit.Diamond, Rank.Five, 2)];
    const play = [c(Suit.Diamond, Rank.Five, 2)];
    const result = checkRed5Priority(hand, play, false);
    expect(result.valid).toBe(false);
  });

  it('有红桃5时出红桃5通过', () => {
    const hand = [c(Suit.Heart, Rank.Five, 1), c(Suit.Diamond, Rank.Five, 2)];
    const play = [c(Suit.Heart, Rank.Five, 1)];
    const result = checkRed5Priority(hand, play, false);
    expect(result.valid).toBe(true);
  });
});

describe('2V2胜负判定', () => {
  it('红方1+2名 → 红方胜', () => {
    // 座位0,1是红方
    const factions = [Faction.RedTeam, Faction.RedTeam, Faction.BlackTeam, Faction.BlackTeam];
    const result = judge2v2Result([0, 1, 2, 3], factions);
    expect(result).toBe(Faction.RedTeam);
  });

  it('红方1+3名 → 红方胜', () => {
    const factions = [Faction.RedTeam, Faction.BlackTeam, Faction.RedTeam, Faction.BlackTeam];
    const result = judge2v2Result([0, 1, 2, 3], factions);
    expect(result).toBe(Faction.RedTeam);
  });

  it('红方1+4名 → 平局', () => {
    const factions = [Faction.RedTeam, Faction.BlackTeam, Faction.BlackTeam, Faction.RedTeam];
    const result = judge2v2Result([0, 1, 2, 3], factions);
    expect(result).toBe('draw');
  });

  it('黑方1+2名 → 黑方胜', () => {
    const factions = [Faction.BlackTeam, Faction.BlackTeam, Faction.RedTeam, Faction.RedTeam];
    const result = judge2v2Result([0, 1, 2, 3], factions);
    expect(result).toBe(Faction.BlackTeam);
  });
});

describe('独红胜负判定', () => {
  it('独红第1名 → 独红胜', () => {
    expect(judgeSoloResult([0, 1, 2, 3], 0)).toBe(Faction.RedSolo);
  });

  it('独红第2名 → 独红胜', () => {
    expect(judgeSoloResult([1, 0, 2, 3], 0)).toBe(Faction.RedSolo);
  });

  it('独红第3名 → 独红胜', () => {
    expect(judgeSoloResult([1, 2, 0, 3], 0)).toBe(Faction.RedSolo);
  });

  it('独红第4名 → 黑方胜', () => {
    expect(judgeSoloResult([1, 2, 3, 0], 0)).toBe(Faction.BlackTeam);
  });
});

describe('抗供规则', () => {
  it('输家持有王炸 → 触发抗供', () => {
    const hands: Card[][] = [
      [], // 座位0
      [c(Suit.Joker, Rank.BigJoker, 53), c(Suit.Joker, Rank.SmallJoker, 52)], // 座位1
      [], // 座位2
      [c(Suit.Spade, Rank.Ace, 1)], // 座位3
    ];
    expect(checkAntiTribute(hands, [1, 3])).toBe(true);
  });

  it('输家只有大王 → 不触发', () => {
    const hands: Card[][] = [
      [],
      [c(Suit.Joker, Rank.BigJoker, 53)],
      [],
      [c(Suit.Spade, Rank.Ace, 1)],
    ];
    expect(checkAntiTribute(hands, [1, 3])).toBe(false);
  });
});

describe('供牌规则', () => {
  it('最大可上供牌（排除红3）', () => {
    const hand = [
      c(Suit.Heart, Rank.Three, 1), // 红桃3 → 不可上供
      c(Suit.Spade, Rank.Ace, 2),
      c(Suit.Diamond, Rank.King, 3),
    ];
    const biggest = getBiggestTributableCard(hand);
    expect(biggest?.rank).toBe(Rank.Ace);
  });

  it('红桃3不可上供', () => {
    expect(isTributable(c(Suit.Heart, Rank.Three, 1))).toBe(false);
  });

  it('方块3不可上供', () => {
    expect(isTributable(c(Suit.Diamond, Rank.Three, 2))).toBe(false);
  });

  it('黑桃3可以上供', () => {
    expect(isTributable(c(Suit.Spade, Rank.Three, 3))).toBe(true);
  });

  it('大王可以上供', () => {
    expect(isTributable(c(Suit.Joker, Rank.BigJoker, 53))).toBe(true);
  });
});

describe('爆3规则', () => {
  it('持有红桃3可以爆3', () => {
    const hand = [c(Suit.Heart, Rank.Three, 1), c(Suit.Spade, Rank.Ace, 2)];
    expect(canBomb3(hand)).toBe(true);
  });

  it('没有红桃3不能爆3', () => {
    const hand = [c(Suit.Diamond, Rank.Three, 1), c(Suit.Spade, Rank.Ace, 2)];
    expect(canBomb3(hand)).toBe(false);
  });

  it('超级炸弹校验（万能红桃3+4张4）', () => {
    const cards = [
      c(Suit.Heart, Rank.Three, 10),
      c(Suit.Heart, Rank.Four, 20),
      c(Suit.Spade, Rank.Four, 21),
      c(Suit.Club, Rank.Four, 22),
      c(Suit.Diamond, Rank.Four, 23),
    ];
    expect(isSuperBombValid(cards, true)).toBe(true);
  });

  it('未万能化时超级炸弹无效', () => {
    const cards = [
      c(Suit.Heart, Rank.Three, 10),
      c(Suit.Heart, Rank.Four, 20),
      c(Suit.Spade, Rank.Four, 21),
      c(Suit.Club, Rank.Four, 22),
      c(Suit.Diamond, Rank.Four, 23),
    ];
    expect(isSuperBombValid(cards, false)).toBe(false);
  });
});

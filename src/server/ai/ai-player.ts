/**
 * 捉红三 - AI 玩家实现
 * 支持 easy / normal / hard 三档难度
 */

import type { Card, Faction, SeatInfo, PlayerAction } from '../../shared/types';
import { ActionType, GamePhase, Suit, Rank, CardPattern } from '../../shared/types';
import type { ISeat, ActionRequest, GameEvent } from '../room/seat';
import { findValidPlays, detectPattern, canBeat } from '../../shared/card-type';
import { findHeart3, findDiamond3, findHeart5, hasRocket } from '../../shared/card';

export class AISeat implements ISeat {
  readonly seatIndex: number;
  readonly isAI = true;
  readonly name: string;
  hand: Card[] = [];
  faction: Faction = 'unknown' as Faction;
  isEliminated = false;
  finishRank?: number;

  private difficulty: 'easy' | 'normal' | 'hard';

  constructor(seatIndex: number, name: string, difficulty: 'easy' | 'normal' | 'hard' = 'normal') {
    this.seatIndex = seatIndex;
    this.name = name;
    this.difficulty = difficulty;
  }

  async requestAction(request: ActionRequest): Promise<PlayerAction> {
    await this.delay(400 + Math.random() * 800);

    switch (request.type) {
      case ActionType.LiberateDecision:
        return this.decideLiberate(request);
      case ActionType.Bomb3Decision:
        return this.decideBomb3(request);
      case ActionType.FollowBomb3:
        return this.decideFollowBomb3(request);
      case ActionType.PlayCards:
        return this.decidePlay(request);
      default:
        return { type: ActionType.Pass } as PlayerAction;
    }
  }

  notify(_event: GameEvent): void {}

  getSeatInfo(): SeatInfo {
    return {
      seatIndex: this.seatIndex,
      isAI: true,
      name: this.name,
      handCount: this.hand.length,
      faction: this.faction,
      isEliminated: this.isEliminated,
      finishRank: this.finishRank,
    };
  }

  // ===== 解放决策 =====
  private decideLiberate(request: ActionRequest): PlayerAction {
    const hand = request.hand ?? this.hand;

    // 评估解放的利弊
    const fives = hand.filter(c => c.rank === Rank.Five);
    const heart5 = findHeart5(hand);

    // 如果手里5很少（0-1张），解放不亏
    if (fives.length <= 1) {
      return { type: ActionType.LiberateDecision, liberate: true };
    }

    // 如果有对5或更多，不解放（保留5可以出牌）
    if (fives.length >= 2) {
      return { type: ActionType.LiberateDecision, liberate: false };
    }

    // 随机
    return { type: ActionType.LiberateDecision, liberate: Math.random() > 0.4 };
  }

  // ===== 爆3决策 =====
  private decideBomb3(request: ActionRequest): PlayerAction {
    const hand = request.hand ?? this.hand;

    // 评估是否爆3
    const has4s = hand.filter(c => c.rank === Rank.Four).length;
    const handSize = hand.length;

    // 手里有很多4 → 爆3能组成超级炸弹
    if (has4s >= 3) {
      return { type: ActionType.Bomb3Decision, bomb3: true };
    }

    // 手牌多且没有4 → 爆3意义不大
    if (handSize > 10 && has4s === 0) {
      return { type: ActionType.Bomb3Decision, bomb3: Math.random() > 0.6 };
    }

    // 手牌少 → 倾向爆3（可能能一波带走）
    if (handSize <= 6) {
      return { type: ActionType.Bomb3Decision, bomb3: true };
    }

    return { type: ActionType.Bomb3Decision, bomb3: Math.random() > 0.5 };
  }

  // ===== 跟报决策 =====
  private decideFollowBomb3(request: ActionRequest): PlayerAction {
    // 60%概率跟报
    return { type: ActionType.FollowBomb3, follow: Math.random() > 0.4 };
  }

  // ===== 出牌决策 =====
  private decidePlay(request: ActionRequest): PlayerAction {
    const hand = request.hand ?? this.hand;
    const params = request.params ?? {};
    const canPassNow = params.canPass as boolean ?? false;
    const lastPlay = params.lastPlay as { pattern: ReturnType<typeof detectPattern> } | null ?? null;
    const mustInclude = params.mustInclude as Card | null ?? null;
    const heart3IsWild = params.heart3IsWild as boolean ?? false;

    // 找出所有合法出牌
    const validPlays = findValidPlays(hand, lastPlay?.pattern ?? null, heart3IsWild);

    // 过滤必须包含的牌
    let filteredPlays = validPlays;
    if (mustInclude) {
      filteredPlays = validPlays.filter(play =>
        play.some(c => c.id === mustInclude.id)
      );
    }

    // 没有合法出牌 → 过牌
    if (filteredPlays.length === 0) {
      if (canPassNow) return { type: ActionType.Pass };
      if (validPlays.length > 0) return { type: ActionType.PlayCards, cards: validPlays[0] };
      return { type: ActionType.Pass };
    }

    // 根据难度选择策略
    switch (this.difficulty) {
      case 'easy': return this.playEasy(filteredPlays, canPassNow);
      case 'hard': return this.playHard(filteredPlays, hand, canPassNow, lastPlay);
      default: return this.playNormal(filteredPlays, hand, canPassNow, lastPlay);
    }
  }

  // ===== 简单AI：随机出牌 =====
  private playEasy(plays: Card[][], canPass: boolean): PlayerAction {
    if (canPass && Math.random() < 0.25) return { type: ActionType.Pass };
    const idx = Math.floor(Math.random() * plays.length);
    return { type: ActionType.PlayCards, cards: plays[idx] };
  }

  // ===== 普通AI：出最小的牌，保留炸弹 =====
  private playNormal(
    plays: Card[][], hand: Card[], canPass: boolean,
    lastPlay: { pattern: ReturnType<typeof detectPattern> } | null
  ): PlayerAction {
    // 自由出牌
    if (!lastPlay) {
      return this.freePlay(plays, hand);
    }

    // 压牌
    return this.beatPlay(plays, hand, canPass, lastPlay.pattern);
  }

  // ===== 困难AI：更智能的策略 =====
  private playHard(
    plays: Card[][], hand: Card[], canPass: boolean,
    lastPlay: { pattern: ReturnType<typeof detectPattern> } | null
  ): PlayerAction {
    if (!lastPlay) {
      return this.freePlayHard(plays, hand);
    }
    return this.beatPlayHard(plays, hand, canPass, lastPlay.pattern);
  }

  // ===== 自由出牌策略 =====
  private freePlay(plays: Card[][], hand: Card[]): PlayerAction {
    // 分类牌型
    const singles = plays.filter(p => p.length === 1);
    const pairs = plays.filter(p => p.length === 2 && !this.isRocket(p));
    const triples = plays.filter(p => p.length === 3);
    const bombs = plays.filter(p => p.length >= 3 && !this.isRocket(p));
    const nonBombs = plays.filter(p => p.length <= 2 && !this.isRocket(p));

    // 如果只剩一手牌，直接出
    if (hand.length <= 4) {
      return { type: ActionType.PlayCards, cards: plays[0] };
    }

    // 优先出最小的非炸弹
    if (nonBombs.length > 0) {
      const sorted = this.sortByMinRank(nonBombs);
      return { type: ActionType.PlayCards, cards: sorted[0] };
    }

    // 只有炸弹 → 出最小的
    if (bombs.length > 0) {
      const sorted = this.sortByMinRank(bombs);
      return { type: ActionType.PlayCards, cards: sorted[0] };
    }

    return { type: ActionType.PlayCards, cards: plays[0] };
  }

  // ===== 自由出牌（困难） =====
  private freePlayHard(plays: Card[][], hand: Card[]): PlayerAction {
    // 如果手牌能一手出完，直接出
    const allAsOne = detectPattern(hand, false);
    if (allAsOne.pattern !== CardPattern.Invalid) {
      return { type: ActionType.PlayCards, cards: [...hand] };
    }

    // 优先出单张小牌
    const singles = plays.filter(p => p.length === 1);
    const pairs = plays.filter(p => p.length === 2 && !this.isRocket(p));

    // 出最小的单张
    if (singles.length > 0) {
      const sorted = this.sortByMinRank(singles);
      return { type: ActionType.PlayCards, cards: sorted[0] };
    }

    // 出最小的对子
    if (pairs.length > 0) {
      const sorted = this.sortByMinRank(pairs);
      return { type: ActionType.PlayCards, cards: sorted[0] };
    }

    // 其他情况出最小的非炸弹
    const nonBombs = plays.filter(p => !this.isBomb(p));
    if (nonBombs.length > 0) {
      return { type: ActionType.PlayCards, cards: this.sortByMinRank(nonBombs)[0] };
    }

    return { type: ActionType.PlayCards, cards: plays[0] };
  }

  // ===== 压牌策略 =====
  private beatPlay(
    plays: Card[][], hand: Card[], canPass: boolean,
    lastPattern: ReturnType<typeof detectPattern>
  ): PlayerAction {
    // 分离炸弹和非炸弹
    const nonBombs = plays.filter(p => !this.isBomb(p) && !this.isRocket(p));
    const bombs = plays.filter(p => this.isBomb(p) || this.isRocket(p));

    // 优先用非炸弹压
    if (nonBombs.length > 0) {
      const sorted = this.sortByMinRank(nonBombs);
      return { type: ActionType.PlayCards, cards: sorted[0] };
    }

    // 用炸弹压（如果值得）
    if (bombs.length > 0 && hand.length <= 8) {
      return { type: ActionType.PlayCards, cards: this.sortByMinRank(bombs)[0] };
    }

    // 过牌
    if (canPass) return { type: ActionType.Pass };

    return { type: ActionType.PlayCards, cards: plays[0] };
  }

  // ===== 压牌策略（困难） =====
  private beatPlayHard(
    plays: Card[][], hand: Card[], canPass: boolean,
    lastPattern: ReturnType<typeof detectPattern>
  ): PlayerAction {
    const nonBombs = plays.filter(p => !this.isBomb(p) && !this.isRocket(p));
    const bombs = plays.filter(p => this.isBomb(p) || this.isRocket(p));

    // 优先用非炸弹压（最小的）
    if (nonBombs.length > 0) {
      const sorted = this.sortByMinRank(nonBombs);
      return { type: ActionType.PlayCards, cards: sorted[0] };
    }

    // 手牌少（≤5）时用炸弹
    if (bombs.length > 0 && hand.length <= 5) {
      return { type: ActionType.PlayCards, cards: this.sortByMinRank(bombs)[0] };
    }

    // 如果上一手是很小的牌，不值得用炸弹
    if (canPass && lastPattern.mainRank <= Rank.Ace) {
      return { type: ActionType.Pass };
    }

    // 手牌多且有炸弹，选择性使用
    if (bombs.length > 0 && hand.length <= 8 && lastPattern.isBomb) {
      return { type: ActionType.PlayCards, cards: this.sortByMinRank(bombs)[0] };
    }

    if (canPass) return { type: ActionType.Pass };
    return { type: ActionType.PlayCards, cards: plays[0] };
  }

  // ===== 工具方法 =====

  private sortByMinRank(plays: Card[][]): Card[][] {
    return [...plays].sort((a, b) => {
      const minA = Math.min(...a.map(c => c.rank));
      const minB = Math.min(...b.map(c => c.rank));
      return minA - minB;
    });
  }

  private isBomb(cards: Card[]): boolean {
    if (cards.length >= 3) {
      const ranks = cards.map(c => c.rank);
      return ranks.every(r => r === ranks[0]);
    }
    return false;
  }

  private isRocket(cards: Card[]): boolean {
    return cards.length === 2 &&
      cards.some(c => c.rank === Rank.BigJoker) &&
      cards.some(c => c.rank === Rank.SmallJoker);
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

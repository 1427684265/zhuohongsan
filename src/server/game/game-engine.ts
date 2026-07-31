/**
 * 捉红三 - 游戏引擎
 * 服务端权威逻辑，串联所有规则模块
 */

import type { Card, GameState, Faction, SeatInfo, PatternResult, RoundResult, IdentityHint } from '../../shared/types';
import { GamePhase, ActionType, CardPattern, Suit, Rank } from '../../shared/types';
import type { ServerMessage } from '../../shared/protocol';
import type { ITransport } from '../transport/transport';
import type { ISeat } from '../room/seat';
import { dealCards, liberateFives, findHeart5 } from '../../shared/card';
import { determineFactions, inferFactionFromPlay } from './faction';
import { canLiberate } from './rules-red5';
import { canBomb3, canFollowBomb3, createBomb3Effect } from './rules-bomb';
import { validatePlay, canPass, getMustIncludeCard } from './rules-play';
import { findValidPlays } from '../../shared/card-type';
import { judgeGameResult } from './rules-win';
import { checkAntiTribute, getBiggestTributableCard } from './rules-tribute';
import { removeCards } from '../../shared/types';

export class GameEngine {
  private static readonly TURN_DURATION_MS = 20_000;
  private state: GameState;
  private seats: ISeat[];
  private transport: ITransport;
  private factionResult: ReturnType<typeof determineFactions> | null = null;
  private bomb3Decided: boolean = false;  // 爆3决策是否已完成（每局仅一次机会）
  private heart5LiberatorSeat: number = -1; // 红桃5解放者的座位号
  private heart5HolderSeat: number = -1; // 红桃5持有者的座位号
  private revealedFactions: Set<number> = new Set(); // 已公开阵营的座位号

  constructor(seats: ISeat[], transport: ITransport) {
    this.seats = seats;
    this.transport = transport;
    this.state = this.createInitialState(seats.length);
  }

  /** 创建初始游戏状态 */
  private createInitialState(playerCount: number): GameState {
    return {
      phase: GamePhase.Waiting,
      playerCount,
      currentSeatIndex: 0,
      lastPlay: null,
      passCount: 0,
      hands: [],
      factions: new Array(playerCount).fill('unknown'),
      liberated: false,
      hasPlayedBefore: false,
      bomb3Used: false,
      heart3IsWild: false,
      followBomb3Seat: -1,
      playHistory: [],
      rankings: [],
      identityHints: [],
    };
  }

  /** 开始新游戏 */
  async startGame(): Promise<void> {
    // 1. 发牌
    this.state.phase = GamePhase.Dealing;
    const hands = dealCards(this.state.playerCount);
    this.state.hands = hands;

    // 更新座位手牌
    for (let i = 0; i < this.seats.length; i++) {
      this.seats[i].hand = hands[i];
    }

    // 2. 判定阵营（服务端内部记录，不公开给客户端）
    this.factionResult = determineFactions(hands);
    for (let i = 0; i < this.state.playerCount; i++) {
      this.seats[i].faction = this.factionResult.factions[i];
    }

    // 3. 通知所有玩家游戏开始
    for (let i = 0; i < this.seats.length; i++) {
      this.sendToClient(i, {
        type: 'SERVER_GAME_START',
        seatIndex: i,
        hand: hands[i],
        playerCount: this.state.playerCount,
        seats: this.getPublicSeats(),
      });
    }

    // 4. 进入解放阶段
    await this.enterLiberationPhase();
  }

  /** 进入解放阶段（必须步骤：红桃5持有者必须做出是否解放的决策） */
  private async enterLiberationPhase(): Promise<void> {
    this.state.phase = GamePhase.Liberation;

    // 找到红桃5持有者
    const heart5Seat = this.state.hands.findIndex(hand => !!findHeart5(hand));
    this.heart5HolderSeat = heart5Seat; // 记录红桃5持有者

    if (heart5Seat >= 0) {
      // 【必须动作】强制向红桃5持有者询问是否解放，不可跳过
      this.sendToClient(heart5Seat, {
        type: 'SERVER_LIBERATION_PROMPT',
        hasChoice: true,
      });

      const action = await this.seats[heart5Seat].requestAction({
        type: ActionType.LiberateDecision,
        hand: this.state.hands[heart5Seat],
      });

      if (action.type === ActionType.LiberateDecision && action.liberate) {
        // 执行解放：清除全场所有花色的5
        const { removedCards, newHands } = liberateFives(this.state.hands);
        this.state.hands = newHands;
        this.state.liberated = true;
        this.heart5LiberatorSeat = heart5Seat;

        // 更新座位手牌
        for (let i = 0; i < this.seats.length; i++) {
          this.seats[i].hand = newHands[i];
        }

        // 通知所有人解放结果
        this.broadcast({
          type: 'SERVER_LIBERATED',
          removedCards,
          seats: this.getPublicSeats(),
        });
      } else {
        // 不解放：红桃5保留，首轮出牌必须携带红桃5（由 rules-red5 校验）。
        // 同步给所有客户端写入日志，避免只看到后续“出了♥5”但不知道前面选择了不解放。
        this.broadcast({
          type: 'SERVER_LIBERATION_DECLINED',
          seatIndex: heart5Seat,
        });
      }
    }

    // 【必须步骤】解放阶段结束后，若红桃3持有者存在，立即强制询问爆3决策
    await this.handleMandatoryBomb3Decision();

    // 进入出牌阶段
    await this.enterPlayPhase();
  }

  /**
   * 强制爆3决策（发牌 & 解放阶段结束后立即执行）
   * 红桃3持有者必须在首轮出牌前做出是否爆3的决定，不可跳过
   */
  private async handleMandatoryBomb3Decision(): Promise<void> {
    if (this.bomb3Decided || this.state.bomb3Used) return;

    // 找到红桃3持有者
    const heart3Seat = this.state.hands.findIndex(hand =>
      hand.some(c => c.suit === Suit.Heart && c.rank === Rank.Three)
    );

    if (heart3Seat < 0) {
      // 无人持有红桃3，跳过爆3决策
      this.bomb3Decided = true;
      return;
    }

    // 【必须动作】强制向红桃3持有者询问是否爆3，不可跳过
    this.bomb3Decided = true;
    await this.handleBomb3Decision(heart3Seat);
  }

  /** 进入出牌阶段 */
  private async enterPlayPhase(): Promise<void> {
    this.state.phase = this.state.hasPlayedBefore ? GamePhase.Playing : GamePhase.FirstPlay;

    // 首轮出牌权给红桃5持有者（无论是否解放）
    if (!this.state.hasPlayedBefore) {
      if (this.heart5HolderSeat >= 0) {
        // 红桃5持有者先出牌
        this.state.currentSeatIndex = this.heart5HolderSeat;
      } else {
        // 没有红桃5时（异常情况），给座位0
        this.state.currentSeatIndex = 0;
      }
    }

    await this.runPlayLoop();
  }

  /** 出牌主循环 */
  private async runPlayLoop(): Promise<void> {
    while (this.state.phase === GamePhase.FirstPlay || this.state.phase === GamePhase.Playing) {
      const currentSeat = this.state.currentSeatIndex;

      // 跳过已出完牌的玩家
      if (this.seats[currentSeat].isEliminated) {
        this.nextSeat();
        continue;
      }

      // 爆3决策已在解放阶段后强制完成，此处无需重复询问

      // 请求玩家出牌
      const mustInclude = getMustIncludeCard(this.state, currentSeat);
      const canPassNow = canPass(this.state, currentSeat);
      const deadlineAt = Date.now() + GameEngine.TURN_DURATION_MS;

      // 所有客户端都需要同步当前行动者，不能只让本地操作方收到状态。
      this.broadcast({
        type: 'SERVER_TURN_CHANGED',
        seatIndex: currentSeat,
        deadlineAt,
      });

      this.sendToClient(currentSeat, {
        type: 'SERVER_YOUR_TURN',
        mustInclude: mustInclude ?? undefined,
        canPass: canPassNow,
        lastPlay: this.state.lastPlay,
        deadlineAt,
      });

      const action = await this.seats[currentSeat].requestAction({
        type: ActionType.PlayCards,
        hand: this.state.hands[currentSeat],
        params: {
          heart3IsWild: this.state.heart3IsWild,
          canPass: canPassNow,
          lastPlay: this.state.lastPlay,
          mustInclude,
        },
      });

      if (action.type === ActionType.Pass) {
        if (canPassNow) {
          // 过牌
          this.handlePass(currentSeat);
        } else if (this.seats[currentSeat].isAI) {
          // AI 在自由出牌/首轮等不可过牌场景返回了过牌：改用服务端兜底合法出牌，避免同一座位无限重试。
          await this.resolveInvalidAiAction(currentSeat, undefined, '当前不能过牌', mustInclude, canPassNow);
        } else {
          this.sendToClient(currentSeat, {
            type: 'SERVER_PLAY_ERROR',
            message: '当前不能过牌',
          });
          continue;
        }
      } else if (action.type === ActionType.PlayCards) {
        // 出牌
        const result = validatePlay(this.state, currentSeat, action.cards);
        if (result.valid) {
          await this.handlePlay(currentSeat, action.cards, result.pattern);
        } else if (this.seats[currentSeat].isAI) {
          // AI 出现非法动作时不要卡在同一个座位。人类玩家仍然收到错误并重新选择。
          await this.resolveInvalidAiAction(currentSeat, action.cards, result.reason ?? '非法出牌', mustInclude, canPassNow);
        } else {
          // 出牌无效，通知玩家重新选择
          this.sendToClient(currentSeat, {
            type: 'SERVER_PLAY_ERROR',
            message: result.reason ?? '非法出牌',
            cards: action.cards,
          });
          continue; // 重新请求
        }
      } else if (this.seats[currentSeat].isAI) {
        await this.resolveInvalidAiAction(currentSeat, undefined, '无效动作', mustInclude, canPassNow);
      } else {
        // 无效动作，重新请求
        continue;
      }
    }
  }

  /**
   * AI 返回非法动作时的服务端兜底。
   *
   * 人类玩家可以看到错误并重新选择；AI 没有交互 UI，如果继续重新请求，
   * 容易反复返回同一个非法动作，表现为某个 AI 座位计时器一直重置到 20 秒。
   */
  private async resolveInvalidAiAction(
    seatIndex: number,
    attemptedCards: Card[] | undefined,
    reason: string,
    mustInclude: Card | null,
    canPassNow: boolean
  ): Promise<void> {
    console.warn(
      `[GameEngine] AI 座位${seatIndex + 1}非法动作：${reason}`,
      attemptedCards?.map(card => `${card.suit}-${card.rank}-${card.id}`) ?? []
    );

    // 跟牌阶段 AI 本来就允许过牌，非法动作直接按过牌处理，避免为了省炸弹等策略反复非法重试。
    if (canPassNow) {
      this.handlePass(seatIndex);
      return;
    }

    // 自由出牌/首轮不能过牌时，从服务端规则重新挑一手真正能通过 validatePlay 的牌。
    const fallback = this.findServerValidPlay(seatIndex, mustInclude);
    if (fallback) {
      await this.handlePlay(seatIndex, fallback.cards, fallback.pattern);
      return;
    }

    // 理论上单张手牌总能出；如果规则组合仍然找不到合法牌，至少跳到下一家，避免死循环。
    console.warn(`[GameEngine] AI 座位${seatIndex + 1}没有找到兜底合法出牌，强制跳过本轮`);
    this.nextSeat();
  }

  /** 用完整服务端规则筛选 AI 兜底出牌，避免只按牌型枚举而漏掉红3/红5等附加规则。 */
  private findServerValidPlay(seatIndex: number, mustInclude: Card | null): { cards: Card[]; pattern: PatternResult } | null {
    const candidates = findValidPlays(
      this.state.hands[seatIndex],
      this.state.lastPlay?.pattern ?? null,
      this.state.heart3IsWild
    );

    for (const cards of candidates) {
      if (mustInclude && !cards.some(card => card.id === mustInclude.id)) continue;
      const result = validatePlay(this.state, seatIndex, cards);
      if (result.valid) {
        return { cards, pattern: result.pattern };
      }
    }

    return null;
  }

  /** 处理出牌 */
  private async handlePlay(seatIndex: number, cards: Card[], pattern: PatternResult): Promise<void> {
    // 更新状态
    this.state.hands[seatIndex] = removeCards(this.state.hands[seatIndex], cards);
    this.seats[seatIndex].hand = this.state.hands[seatIndex];
    this.state.lastPlay = { seatIndex, cards, pattern };
    this.state.passCount = 0;
    this.state.hasPlayedBefore = true;

    if (this.state.phase === GamePhase.FirstPlay) {
      this.state.phase = GamePhase.Playing;
    }

    // 记录出牌历史
    this.state.playHistory.push({
      seatIndex,
      cards,
      pattern,
      timestamp: Date.now(),
    });

    // 通知所有人
    this.broadcast({
      type: 'SERVER_PLAYER_PLAYED',
      seatIndex,
      cards,
      pattern,
      handCount: this.state.hands[seatIndex].length,
    });

    // 身份推理：打出纯黑3 → 黑方
    const inferred = inferFactionFromPlay(seatIndex, cards, this.state.factions);
    if (inferred) {
      this.state.factions[seatIndex] = inferred;
      this.state.identityHints.push({
        seatIndex,
        reason: '打出纯黑色3，判定为黑方',
        inferredFaction: inferred,
      });
      this.broadcast({
        type: 'SERVER_IDENTITY_HINT',
        hint: { seatIndex, reason: '打出纯黑色3', inferredFaction: inferred },
      });
    }

    // 检查是否出完牌
    if (this.state.hands[seatIndex].length === 0) {
      this.seats[seatIndex].isEliminated = true;
      this.seats[seatIndex].finishRank = this.state.rankings.length + 1;
      this.state.rankings.push(seatIndex);

      this.broadcast({
        type: 'SERVER_PLAYER_FINISHED',
        seatIndex,
        rank: this.seats[seatIndex].finishRank!,
      });

      // 检查游戏是否结束
      if (this.isAllFinished()) {
        await this.endGame();
        return;
      }
    }

    // 下一个玩家
    this.nextSeat();
  }

  /** 处理过牌 */
  private handlePass(seatIndex: number): void {
    this.state.passCount++;

    this.broadcast({
      type: 'SERVER_PLAYER_PASSED',
      seatIndex,
    });

    // 检查是否所有其他活跃玩家都过牌（新一轮开始）
    const activePlayers = this.state.hands.filter(h => h.length > 0).length;
    if (this.state.passCount >= activePlayers - 1) {
      // 新一轮：上一手出牌者获得出牌权
      const lastPlayerSeat = this.state.lastPlay?.seatIndex ?? seatIndex;
      this.state.lastPlay = null;
      this.state.passCount = 0;
      this.state.currentSeatIndex = lastPlayerSeat;
      this.broadcast({
        type: 'SERVER_TRICK_RESET',
        leaderSeatIndex: lastPlayerSeat,
      });
    } else {
      this.nextSeat();
    }
  }

  /** 处理爆3决策 */
  private async handleBomb3Decision(seatIndex: number): Promise<void> {
    this.sendToClient(seatIndex, {
      type: 'SERVER_BOMB3_DECISION',
      needDecision: true,
    });

    const action = await this.seats[seatIndex].requestAction({
      type: ActionType.Bomb3Decision,
      hand: this.state.hands[seatIndex],
    });

    if (action.type === ActionType.Bomb3Decision && action.bomb3) {
      this.state.bomb3Used = true;
      this.state.heart3IsWild = true;

      this.broadcast({
        type: 'SERVER_BOMB3_TRIGGERED',
        seatIndex,
      });

      // 所有人只知道正在等待另一张红3表态，不知道持有者是谁。
      this.broadcast({ type: 'SERVER_FOLLOW_BOMB3_WAITING' });

      // 询问方块3持有者是否跟报
      const diamond3Seat = this.state.hands.findIndex(hand =>
        hand.some(c => c.suit === Suit.Diamond && c.rank === Rank.Three)
      );

      if (diamond3Seat >= 0 && diamond3Seat !== seatIndex) {
        await this.handleFollowBomb3Decision(diamond3Seat, seatIndex);
      } else if (diamond3Seat === seatIndex) {
        // 独红时仍模拟另一张红3的思考时间，避免立即暴露身份。
        await this.simulateHiddenFollowCheck();
      }

      this.broadcast({ type: 'SERVER_FOLLOW_BOMB3_SETTLED' });
    }
  }

  private async simulateHiddenFollowCheck(): Promise<void> {
    await new Promise<void>(resolve => setTimeout(resolve, 900));
  }

  /** 处理跟报决策 */
  private async handleFollowBomb3Decision(seatIndex: number, bomb3TriggerSeat: number): Promise<void> {
    this.sendToClient(seatIndex, {
      type: 'SERVER_FOLLOW_BOMB3_DECISION',
      needDecision: true,
    });

    // AI 也保留可感知的思考时间，行为时长不能泄露其是否持有红3。
    if (this.seats[seatIndex].isAI) {
      await this.simulateHiddenFollowCheck();
    }

    const action = await this.seats[seatIndex].requestAction({
      type: ActionType.FollowBomb3,
      hand: this.state.hands[seatIndex],
    });

    const followed = action.type === ActionType.FollowBomb3 && action.follow;

    // 无论跟报还是不跟报，都广播明确结果，便于前端日志记录这次选择。
    this.broadcast({
      type: 'SERVER_FOLLOW_BOMB3_RESULT',
      seatIndex,
      followed,
    });

    if (followed) {
      this.state.followBomb3Seat = seatIndex;
      // 跟报后，爆3者和跟报者都是红方
      this.revealedFactions.add(bomb3TriggerSeat); // 爆3者是红方
      this.revealedFactions.add(seatIndex); // 跟报者也是红方
      // 跟报后，确定所有4人的身份：爆3者和跟报者是红方，其余两人是黑方
      for (let i = 0; i < this.state.playerCount; i++) {
        this.revealedFactions.add(i);
      }
      // 揭示所有阵营
      this.broadcast({
        type: 'SERVER_FACTION_REVEALED',
        seats: this.getPublicSeats(),
      });
    }
  }

  /** 游戏结束 */
  private async endGame(): Promise<void> {
    this.state.phase = GamePhase.RoundEnd;

    // 揭示所有阵营
    for (let i = 0; i < this.state.playerCount; i++) {
      this.state.factions[i] = this.factionResult?.factions[i] ?? 'blackTeam' as Faction;
    }

    const result = judgeGameResult(
      this.state.rankings,
      this.state.factions,
      this.factionResult?.isSolo ?? false,
      this.factionResult?.soloSeat ?? -1
    );


    // 游戏结束，公开所有阵营
    for (let i = 0; i < this.state.playerCount; i++) {
      this.revealedFactions.add(i);
    }
    this.broadcast({
      type: 'SERVER_ROUND_END',
      result,
      seats: this.getPublicSeats(),
    });

    // 进入供牌阶段（如果非平局）
    if (result.winner !== 'draw') {
      await this.enterTributePhase(result);
    }
  }

  /** 供牌阶段 */
  private async enterTributePhase(result: RoundResult): Promise<void> {
    this.state.phase = GamePhase.Tribute;

    const loserSeats = result.rankings.slice(Math.ceil(result.rankings.length / 2));

    // 检查抗供
    const antiTribute = checkAntiTribute(this.state.hands, loserSeats);

    if (antiTribute) {
      this.broadcast({
        type: 'SERVER_TRIBUTE_PHASE',
        role: 'skip',
        action: 'wait',
        antiTribute: true,
      });
      return;
    }

    // 简化版：AI 自动选择供牌
    this.broadcast({
      type: 'SERVER_TRIBUTE_PHASE',
      role: 'skip',
      action: 'wait',
      antiTribute: false,
    });

    // TODO: 完整供牌流程（需要多轮交互）
    this.state.phase = GamePhase.GameOver;
  }

  /** 检查是否所有玩家都出完牌（或只剩最后一个） */
  private isAllFinished(): boolean {
    const activeCount = this.state.hands.filter(h => h.length > 0).length;
    if (activeCount === 0) return true;

    // 只剩最后一人，自动补名次并结束
    if (activeCount === 1) {
      const lastSeat = this.state.hands.findIndex(h => h.length > 0);
      if (lastSeat >= 0 && !this.seats[lastSeat].isEliminated) {
        this.seats[lastSeat].isEliminated = true;
        this.seats[lastSeat].finishRank = this.state.rankings.length + 1;
        this.state.rankings.push(lastSeat);
        this.broadcast({
          type: 'SERVER_PLAYER_FINISHED',
          seatIndex: lastSeat,
          rank: this.seats[lastSeat].finishRank!,
        });
      }
      return true;
    }

    return false;
  }

  /** 切换到下一个玩家 */
  private nextSeat(): void {
    let next = (this.state.currentSeatIndex + 1) % this.state.playerCount;
    let attempts = 0;
    while (this.seats[next].isEliminated && attempts < this.state.playerCount) {
      next = (next + 1) % this.state.playerCount;
      attempts++;
    }
    this.state.currentSeatIndex = next;
  }

  /** 获取公开的座位信息 */
  private getPublicSeats(): SeatInfo[] {
    return this.seats.map(seat => {
      const info = seat.getSeatInfo();
      // 隐藏未公开的阵营
      if (!this.revealedFactions.has(seat.seatIndex)) {
        info.faction = 'unknown' as any;
      }
      return info;
    });
  }

  /** 发送消息给指定客户端 */
  private sendToClient(seatIndex: number, message: ServerMessage): void {
    this.transport.sendToClient(seatIndex, message);
  }

  /** 广播消息给所有客户端 */
  private broadcast(message: ServerMessage): void {
    this.transport.broadcast(message);
  }

  /** 获取当前状态快照 */
  getState(): GameState {
    return { ...this.state };
  }
}

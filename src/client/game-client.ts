/**
 * 捉红三 - 游戏客户端
 * 接收服务端消息，更新 UI，发送玩家操作
 */

import type { ServerMessage } from '../shared/protocol';
import type { Card, SeatInfo, GameState, PatternResult } from '../shared/types';
import { GamePhase, CardPattern } from '../shared/types';
import type { ITransport } from '../server/transport/transport';
import { cardToString } from '../shared/card';

export class GameClient {
  private transport: ITransport;
  private hand: Card[] = [];
  private seats: SeatInfo[] = [];
  private phase: GamePhase = GamePhase.Waiting;
  private mySeatIndex = 0;
  private selectedCards: Card[] = [];
  private canPass = false;
  private lastPlay: { seatIndex: number; cards: Card[]; pattern: PatternResult } | null = null;
  private log: string[] = [];

  constructor(transport: ITransport) {
    this.transport = transport;
    this.setupMessageHandler();
  }

  private setupMessageHandler(): void {
    this.transport.onServerMessage((message: ServerMessage) => {
      this.handleMessage(message);
    });
  }

  private handleMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'SERVER_GAME_START':
        this.onGameStart(message);
        break;
      case 'SERVER_LIBERATION_PROMPT':
        this.onLiberationPrompt(message);
        break;
      case 'SERVER_LIBERATED':
        this.onLiberated(message);
        break;
      case 'SERVER_LIBERATION_DECLINED':
        this.addLog(message.seatIndex === this.mySeatIndex
          ? '你选择不解放红5，红桃5保留，首轮必须带红桃5'
          : `座位${message.seatIndex + 1} 选择不解放红5，红桃5保留`);
        break;
      case 'SERVER_YOUR_TURN':
        this.onYourTurn(message);
        break;
      case 'SERVER_PLAYER_PLAYED':
        this.onPlayerPlayed(message);
        break;
      case 'SERVER_PLAYER_PASSED':
        this.onPlayerPassed(message);
        break;
      case 'SERVER_PLAY_ERROR':
        this.onPlayError(message);
        break;
      case 'SERVER_BOMB3_TRIGGERED':
        this.onBomb3Triggered(message);
        break;
      case 'SERVER_BOMB3_DECISION':
        this.onBomb3Decision(message);
        break;
      case 'SERVER_FOLLOW_BOMB3_WAITING':
        this.addLog('等待其他红3玩家选择是否跟报…');
        break;
      case 'SERVER_FOLLOW_BOMB3_DECISION':
        if (message.needDecision) this.addLog('红桃3已爆3，你是否跟报？');
        break;
      case 'SERVER_FOLLOW_BOMB3_RESULT':
        this.addLog(message.followed
          ? `跟报结果：座位${message.seatIndex + 1} 跟报！红方身份公开`
          : `跟报结果：座位${message.seatIndex + 1} 不跟报`);
        break;
      case 'SERVER_FOLLOW_BOMB3_SETTLED':
        break;
      case 'SERVER_PLAYER_FINISHED':
        this.onPlayerFinished(message);
        break;
      case 'SERVER_ROUND_END':
        this.onRoundEnd(message);
        break;
      case 'SERVER_IDENTITY_HINT':
        this.onIdentityHint(message);
        break;
    }
    this.renderUI();
  }

  private onGameStart(msg: Extract<ServerMessage, { type: 'SERVER_GAME_START' }>): void {
    this.mySeatIndex = msg.seatIndex;
    this.hand = msg.hand;
    this.seats = msg.seats;
    this.addLog(`游戏开始！你是座位 ${msg.seatIndex + 1}，共 ${msg.playerCount} 人`);
    this.addLog(`手牌：${this.hand.map(cardToString).join(' ')}`);
  }

  private onLiberationPrompt(msg: Extract<ServerMessage, { type: 'SERVER_LIBERATION_PROMPT' }>): void {
    if (msg.hasChoice) {
      this.addLog('你可以选择是否解放红5（移除所有5）');
      this.showLiberationChoice();
    }
  }

  private onLiberated(msg: Extract<ServerMessage, { type: 'SERVER_LIBERATED' }>): void {
    this.seats = msg.seats;
    this.addLog(`红5解放！移除了 ${msg.removedCards.length} 张牌`);
  }

  private onYourTurn(msg: Extract<ServerMessage, { type: 'SERVER_YOUR_TURN' }>): void {
    this.canPass = msg.canPass;
    this.lastPlay = msg.lastPlay;

    if (msg.mustInclude) {
      this.addLog(`轮到你出牌（必须包含：${cardToString(msg.mustInclude)}）`);
    } else if (msg.canPass) {
      this.addLog('轮到你出牌（可以过牌）');
    } else {
      this.addLog('轮到你自由出牌');
    }

    if (msg.lastPlay) {
      this.addLog(`上一手：座位${msg.lastPlay.seatIndex + 1} 出了 ${msg.lastPlay.cards.map(cardToString).join(' ')}`);
    }
  }

  private onPlayerPlayed(msg: Extract<ServerMessage, { type: 'SERVER_PLAYER_PLAYED' }>): void {
    if (msg.seatIndex !== this.mySeatIndex) {
      this.addLog(`座位${msg.seatIndex + 1} 出了：${msg.cards.map(cardToString).join(' ')}（剩余${msg.handCount}张）`);
    }
    // 更新座位信息
    const seat = this.seats.find(s => s.seatIndex === msg.seatIndex);
    if (seat) seat.handCount = msg.handCount;
  }

  private onPlayerPassed(msg: Extract<ServerMessage, { type: 'SERVER_PLAYER_PASSED' }>): void {
    if (msg.seatIndex !== this.mySeatIndex) {
      this.addLog(`座位${msg.seatIndex + 1} 过牌`);
    }
  }

  private onPlayError(msg: Extract<ServerMessage, { type: 'SERVER_PLAY_ERROR' }>): void {
    const played = msg.cards && msg.cards.length > 0
      ? `你出的牌：${msg.cards.map(cardToString).join(' ')}；`
      : '';
    this.addLog(`出牌错误：${played}${msg.message}`);
  }

  private onBomb3Triggered(msg: Extract<ServerMessage, { type: 'SERVER_BOMB3_TRIGGERED' }>): void {
    this.addLog(`爆3！座位${msg.seatIndex + 1} 使用了红桃3爆3，红桃3变为万能牌！`);
  }

  private onBomb3Decision(msg: Extract<ServerMessage, { type: 'SERVER_BOMB3_DECISION' }>): void {
    if (msg.needDecision) {
      this.addLog('你是否要跟报？（公开红方身份）');
    }
  }

  private onPlayerFinished(msg: Extract<ServerMessage, { type: 'SERVER_PLAYER_FINISHED' }>): void {
    this.addLog(`座位${msg.seatIndex + 1} 出完牌！名次：第${msg.rank}名`);
    const seat = this.seats.find(s => s.seatIndex === msg.seatIndex);
    if (seat) {
      seat.isEliminated = true;
      seat.finishRank = msg.rank;
      seat.handCount = 0;
    }
  }

  private onRoundEnd(msg: Extract<ServerMessage, { type: 'SERVER_ROUND_END' }>): void {
    this.seats = msg.seats;
    const winnerText = msg.result.winner === 'draw' ? '平局' :
      msg.result.winner === 'redSolo' ? '独红胜利' :
      msg.result.winner === 'redTeam' ? '红方胜利' : '黑方胜利';
    this.addLog(`=== 对局结束：${winnerText} ===`);
    this.addLog(`排名：${msg.result.rankings.map(s => `座位${s + 1}`).join(' > ')}`);
  }

  private onIdentityHint(msg: Extract<ServerMessage, { type: 'SERVER_IDENTITY_HINT' }>): void {
    this.addLog(`身份推理：座位${msg.hint.seatIndex + 1} ${msg.hint.reason}`);
  }

  // ===== 玩家操作 =====

  /** 选择手牌 */
  selectCard(card: Card): void {
    const idx = this.selectedCards.findIndex(c => c.id === card.id);
    if (idx >= 0) {
      this.selectedCards.splice(idx, 1);
    } else {
      this.selectedCards.push(card);
    }
    this.renderUI();
  }

  /** 出牌 */
  playCards(): void {
    if (this.selectedCards.length === 0) return;
    this.transport.sendToServer({
      type: 'CLIENT_PLAY_CARDS',
      cards: [...this.selectedCards],
    });
    this.hand = this.hand.filter(c => !this.selectedCards.some(s => s.id === c.id));
    this.selectedCards = [];
    this.renderUI();
  }

  /** 过牌 */
  pass(): void {
    if (!this.canPass) return;
    this.transport.sendToServer({ type: 'CLIENT_PASS' });
    this.selectedCards = [];
    this.renderUI();
  }

  /** 解放选择 */
  chooseLiberate(liberate: boolean): void {
    this.transport.sendToServer({ type: 'CLIENT_LIBERATE', liberate });
  }

  /** 爆3选择 */
  chooseBomb3(bomb3: boolean): void {
    this.transport.sendToServer({ type: 'CLIENT_BOMB3', bomb3 });
  }

  /** 跟报选择 */
  chooseFollowBomb3(follow: boolean): void {
    this.transport.sendToServer({ type: 'CLIENT_FOLLOW_BOMB3', follow });
  }

  // ===== UI 相关 =====

  private showLiberationChoice(): void {
    // UI 会渲染解放按钮
  }

  private addLog(text: string): void {
    this.log.push(`[${new Date().toLocaleTimeString()}] ${text}`);
    if (this.log.length > 50) this.log.shift();
  }

  getHand(): Card[] { return this.hand; }
  getSelectedCards(): Card[] { return this.selectedCards; }
  getSeats(): SeatInfo[] { return this.seats; }
  getLog(): string[] { return this.log; }
  getPhase(): GamePhase { return this.phase; }
  isMyTurn(): boolean { return this.phase === GamePhase.Playing || this.phase === GamePhase.FirstPlay; }

  /** 渲染 UI（在 main.ts 中被实现） */
  renderUI(): void {
    // 由外部渲染器处理
    if (this.onRender) this.onRender();
  }

  onRender: (() => void) | null = null;
}

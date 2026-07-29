/**
 * 捉红三 - 房间管理
 */

import type { ITransport } from '../transport/transport';
import type { ISeat } from './seat';
import { HumanSeat, ActionDispatcher } from './human-seat';
import { AISeat } from '../ai/ai-player';
import { GameEngine } from '../game/game-engine';

export interface RoomConfig {
  playerCount: number;
  humanCount: number;
  aiDifficulty: 'easy' | 'normal' | 'hard';
}

export class Room {
  readonly roomId: string;
  private seats: ISeat[] = [];
  private engine: GameEngine | null = null;
  private transport: ITransport;
  private config: RoomConfig;
  private dispatcher: ActionDispatcher;

  constructor(roomId: string, transport: ITransport, config: RoomConfig, dispatcher: ActionDispatcher) {
    this.roomId = roomId;
    this.transport = transport;
    this.config = config;
    this.dispatcher = dispatcher;

    this.initSeats();
  }

  private initSeats(): void {
    const { playerCount, humanCount, aiDifficulty } = this.config;

    for (let i = 0; i < humanCount; i++) {
      this.seats.push(new HumanSeat(i, `玩家${i + 1}`, this.dispatcher));
    }

    for (let i = humanCount; i < playerCount; i++) {
      this.seats.push(new AISeat(i, `AI-${i + 1}`, aiDifficulty));
    }
  }

  async startGame(): Promise<void> {
    this.engine = new GameEngine(this.seats, this.transport);
    await this.engine.startGame();
  }

  getState() {
    return {
      roomId: this.roomId,
      seats: this.seats.map(s => s.getSeatInfo()),
      gameState: this.engine?.getState(),
    };
  }
}

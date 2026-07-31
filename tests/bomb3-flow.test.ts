import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/server/game/game-engine';
import { ActionType, Faction, Rank, Suit } from '../src/shared/types';
import type { Card, PlayerAction } from '../src/shared/types';

const card = (suit: Suit, rank: Rank, id: number): Card => ({ suit, rank, id });

function seat(seatIndex: number, hand: Card[], actions: PlayerAction[], isAI = true) {
  return {
    seatIndex,
    isAI,
    name: `P${seatIndex}`,
    hand,
    faction: Faction.Unknown,
    isEliminated: false,
    requestAction: vi.fn(async () => actions.shift()!),
    notify: vi.fn(),
    getSeatInfo() {
      return {
        seatIndex,
        isAI,
        name: this.name,
        handCount: this.hand.length,
        faction: this.faction,
        isEliminated: this.isEliminated,
      };
    },
  };
}

function setup(hands: Card[][], actions: PlayerAction[][]) {
  const seats = hands.map((hand, index) => seat(index, hand, actions[index]));
  const broadcasts: any[] = [];
  const direct: any[] = [];
  const transport = {
    sendToServer: vi.fn(),
    sendToClient: vi.fn((seatIndex: number, message: any) => direct.push({ seatIndex, message })),
    broadcast: vi.fn((message: any) => broadcasts.push(message)),
    onClientMessage: vi.fn(),
    onServerMessage: vi.fn(),
    close: vi.fn(),
  };
  const engine = new GameEngine(seats as any, transport as any);
  (engine as any).state.hands = hands;
  return { engine, seats, broadcasts, direct };
}

afterEach(() => vi.useRealTimers());

describe('爆3跟报流程', () => {
  it('另一位红3持有者会收到跟报选择，并按等待→结果→结束广播', async () => {
    vi.useFakeTimers();
    const heart3 = card(Suit.Heart, Rank.Three, 1);
    const diamond3 = card(Suit.Diamond, Rank.Three, 2);
    const ctx = setup(
      [[heart3], [diamond3], [], []],
      [
        [{ type: ActionType.Bomb3Decision, bomb3: true }],
        [{ type: ActionType.FollowBomb3, follow: true }],
        [],
        [],
      ],
    );

    const running = (ctx.engine as any).handleBomb3Decision(0);
    await vi.runAllTimersAsync();
    await running;

    expect(ctx.seats[1].requestAction).toHaveBeenCalledWith(expect.objectContaining({ type: ActionType.FollowBomb3 }));
    expect(ctx.broadcasts.map(message => message.type)).toEqual(expect.arrayContaining([
      'SERVER_BOMB3_TRIGGERED',
      'SERVER_FOLLOW_BOMB3_WAITING',
      'SERVER_FOLLOW_BOMB3_RESULT',
      'SERVER_FOLLOW_BOMB3_SETTLED',
    ]));
  });

  it('另一位红3持有者不跟报时也会广播明确结果', async () => {
    vi.useFakeTimers();
    const heart3 = card(Suit.Heart, Rank.Three, 1);
    const diamond3 = card(Suit.Diamond, Rank.Three, 2);
    const ctx = setup(
      [[heart3], [diamond3], [], []],
      [
        [{ type: ActionType.Bomb3Decision, bomb3: true }],
        [{ type: ActionType.FollowBomb3, follow: false }],
        [],
        [],
      ],
    );

    const running = (ctx.engine as any).handleBomb3Decision(0);
    await vi.runAllTimersAsync();
    await running;

    expect(ctx.broadcasts).toContainEqual(expect.objectContaining({
      type: 'SERVER_FOLLOW_BOMB3_RESULT',
      seatIndex: 1,
      followed: false,
    }));
    expect(ctx.broadcasts).not.toContainEqual(expect.objectContaining({ type: 'SERVER_FACTION_REVEALED' }));
  });

  it('独红爆3会模拟等待，但不广播无人跟报或独红身份', async () => {
    vi.useFakeTimers();
    const heart3 = card(Suit.Heart, Rank.Three, 1);
    const diamond3 = card(Suit.Diamond, Rank.Three, 2);
    const ctx = setup(
      [[heart3, diamond3], [], [], []],
      [[{ type: ActionType.Bomb3Decision, bomb3: true }], [], [], []],
    );

    const running = (ctx.engine as any).handleBomb3Decision(0);
    await vi.runAllTimersAsync();
    await running;

    expect(ctx.broadcasts.map(message => message.type)).toEqual([
      'SERVER_BOMB3_TRIGGERED',
      'SERVER_FOLLOW_BOMB3_WAITING',
      'SERVER_FOLLOW_BOMB3_SETTLED',
    ]);
    expect(ctx.broadcasts).not.toContainEqual(expect.objectContaining({ type: 'SERVER_FOLLOW_BOMB3_RESULT' }));
    expect(ctx.broadcasts).not.toContainEqual(expect.objectContaining({ type: 'SERVER_FACTION_REVEALED' }));
  });
});

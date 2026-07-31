import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/server/game/game-engine';
import { ActionType, Faction, GamePhase, Rank, Suit } from '../src/shared/types';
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


describe('AI非法动作兜底', () => {
  it('AI跟牌阶段出非法牌时会自动过牌，避免计时器反复重置', async () => {
    const lastK = card(Suit.Heart, Rank.King, 20);
    const badFour = card(Suit.Spade, Rank.Four, 31);
    const ctx = setup(
      [
        [card(Suit.Club, Rank.Six, 1)],
        [card(Suit.Diamond, Rank.Seven, 2)],
        [lastK],
        [badFour, card(Suit.Club, Rank.Eight, 32)],
      ],
      [[], [], [], []],
    );
    Object.assign((ctx.engine as any).state, {
      phase: GamePhase.Playing,
      currentSeatIndex: 3,
      hasPlayedBefore: true,
      lastPlay: {
        seatIndex: 2,
        cards: [lastK],
        pattern: { pattern: 'single', mainRank: Rank.King, isBomb: false, bombLevel: 0 },
      },
      passCount: 0,
    });

    await (ctx.engine as any).resolveInvalidAiAction(3, [badFour], '牌型无法压过上家', null, true);

    expect(ctx.broadcasts).toContainEqual({ type: 'SERVER_PLAYER_PASSED', seatIndex: 3 });
    expect((ctx.engine as any).state.currentSeatIndex).toBe(0);
    expect((ctx.engine as any).state.passCount).toBe(1);
  });

  it('AI不可过牌时会用完整服务端规则挑选兜底合法出牌', async () => {
    const black3 = card(Suit.Club, Rank.Three, 30);
    const diamond3 = card(Suit.Diamond, Rank.Three, 31);
    const ace = card(Suit.Spade, Rank.Ace, 32);
    const ctx = setup(
      [
        [card(Suit.Club, Rank.Six, 1)],
        [card(Suit.Diamond, Rank.Seven, 2)],
        [card(Suit.Heart, Rank.Eight, 3)],
        [black3, diamond3, ace],
      ],
      [[], [], [], []],
    );
    Object.assign((ctx.engine as any).state, {
      phase: GamePhase.Playing,
      currentSeatIndex: 3,
      hasPlayedBefore: true,
      lastPlay: null,
      passCount: 0,
    });

    await (ctx.engine as any).resolveInvalidAiAction(3, undefined, '当前不能过牌', null, false);

    const play = ctx.broadcasts.find(message => message.type === 'SERVER_PLAYER_PLAYED');
    expect(play).toEqual(expect.objectContaining({ type: 'SERVER_PLAYER_PLAYED', seatIndex: 3 }));
    expect(play.cards.some((played: Card) => played.id === diamond3.id)).toBe(true);
    expect((ctx.engine as any).state.currentSeatIndex).toBe(0);
    expect((ctx.engine as any).state.hands[3].some((remaining: Card) => remaining.id === diamond3.id)).toBe(false);
  });
});

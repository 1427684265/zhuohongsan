/**
 * 捉红三 - 客户端 ↔ 服务端 消息协议
 * 单机版和联网版共用同一套协议
 */

import type {
  Card, CardPattern, Faction, GamePhase,
  SeatInfo, PatternResult, RoundResult, TributeRecord, IdentityHint,
} from './types';

// ==================== 客户端 → 服务端（玩家操作） ====================

export interface ClientPlayCards {
  type: 'CLIENT_PLAY_CARDS';
  cards: Card[];
}

export interface ClientPass {
  type: 'CLIENT_PASS';
}

export interface ClientLiberate {
  type: 'CLIENT_LIBERATE';
  liberate: boolean;
}

export interface ClientBomb3 {
  type: 'CLIENT_BOMB3';
  bomb3: boolean;
}

export interface ClientFollowBomb3 {
  type: 'CLIENT_FOLLOW_BOMB3';
  follow: boolean;
}

export interface ClientTributeSelect {
  type: 'CLIENT_TRIBUTE_SELECT';
  card: Card;
}

export interface ClientTributePick {
  type: 'CLIENT_TRIBUTE_PICK';
  card: Card;
}

export interface ClientReturnTribute {
  type: 'CLIENT_RETURN_TRIBUTE';
  card: Card;
}

export interface ClientReady {
  type: 'CLIENT_READY';
}

export interface ClientJoinRoom {
  type: 'CLIENT_JOIN_ROOM';
  roomId: string;
  playerName: string;
}

export interface ClientCreateRoom {
  type: 'CLIENT_CREATE_ROOM';
  playerName: string;
  playerCount: number;
}

/** 所有客户端消息 */
export type ClientMessage =
  | ClientPlayCards
  | ClientPass
  | ClientLiberate
  | ClientBomb3
  | ClientFollowBomb3
  | ClientTributeSelect
  | ClientTributePick
  | ClientReturnTribute
  | ClientReady
  | ClientJoinRoom
  | ClientCreateRoom;

// ==================== 服务端 → 客户端（游戏事件） ====================

export interface ServerGameStart {
  type: 'SERVER_GAME_START';
  seatIndex: number;
  hand: Card[];
  playerCount: number;
  seats: SeatInfo[];
}

export interface ServerPhaseChange {
  type: 'SERVER_PHASE_CHANGE';
  phase: GamePhase;
}

export interface ServerLiberationPrompt {
  type: 'SERVER_LIBERATION_PROMPT';
  /** 是否持有红桃5（有选择权） */
  hasChoice: boolean;
}

export interface ServerLiberated {
  type: 'SERVER_LIBERATED';
  removedCards: Card[];
  seats: SeatInfo[];
}

export interface ServerLiberationDeclined {
  type: 'SERVER_LIBERATION_DECLINED';
  /** 红桃5持有者/做出不解放选择的座位。 */
  seatIndex: number;
}

export interface ServerYourTurn {
  type: 'SERVER_YOUR_TURN';
  /** 当前必须出的牌（首轮强制红5等） */
  mustInclude?: Card;
  /** 是否可以过牌（自由出牌时不能过） */
  canPass: boolean;
  /** 上一手出牌信息 */
  lastPlay: {
    seatIndex: number;
    cards: Card[];
    pattern: PatternResult;
  } | null;
  /** 由引擎生成的本回合截止时间（毫秒时间戳），客户端只负责展示 */
  deadlineAt?: number;
}

/** 广播当前行动玩家，供所有客户端同步头像高亮与桌面状态 */
export interface ServerTurnChanged {
  type: 'SERVER_TURN_CHANGED';
  seatIndex: number;
  /** 当前行动回合的截止时间（毫秒时间戳） */
  deadlineAt?: number;
}

/** 一轮跟牌结束，上一手保留牌与“不出”提示应同时清空 */
export interface ServerTrickReset {
  type: 'SERVER_TRICK_RESET';
  leaderSeatIndex: number;
}

export interface ServerPlayerPlayed {
  type: 'SERVER_PLAYER_PLAYED';
  seatIndex: number;
  cards: Card[];
  pattern: PatternResult;
  handCount: number;
}

export interface ServerPlayerPassed {
  type: 'SERVER_PLAYER_PASSED';
  seatIndex: number;
}

export interface ServerPlayError {
  type: 'SERVER_PLAY_ERROR';
  message: string;
  /** 本次被拒绝的出牌，便于客户端日志展示。 */
  cards?: Card[];
}

export interface ServerBomb3Triggered {
  type: 'SERVER_BOMB3_TRIGGERED';
  seatIndex: number;
}

export interface ServerBomb3Decision {
  type: 'SERVER_BOMB3_DECISION';
  /** 是否需要你决策（你是方块3持有者） */
  needDecision: boolean;
}

export interface ServerFollowBomb3Decision {
  type: 'SERVER_FOLLOW_BOMB3_DECISION';
  /** 是否需要你决策（你是方块3持有者） */
  needDecision: boolean;
}

/** 爆3后统一进入跟报等待态，不公开另一张红3由谁持有。 */
export interface ServerFollowBomb3Waiting {
  type: 'SERVER_FOLLOW_BOMB3_WAITING';
}

/** 跟报检查结束；若没有单独的跟报结果，前端可记录为没有其他玩家跟报。 */
export interface ServerFollowBomb3Settled {
  type: 'SERVER_FOLLOW_BOMB3_SETTLED';
}

export interface ServerFollowBomb3Result {
  type: 'SERVER_FOLLOW_BOMB3_RESULT';
  /** 做出跟报/不跟报选择的方块3持有者。 */
  seatIndex: number;
  /** true=跟报，false=明确选择不跟报。 */
  followed: boolean;
}

export interface ServerFactionRevealed {
  type: 'SERVER_FACTION_REVEALED';
  seats: SeatInfo[];
}

export interface ServerIdentityHint {
  type: 'SERVER_IDENTITY_HINT';
  hint: IdentityHint;
}

export interface ServerPlayerFinished {
  type: 'SERVER_PLAYER_FINISHED';
  seatIndex: number;
  rank: number;
}

export interface ServerRoundEnd {
  type: 'SERVER_ROUND_END';
  result: RoundResult;
  seats: SeatInfo[];
}

export interface ServerTributePhase {
  type: 'SERVER_TRIBUTE_PHASE';
  /** 你的角色：winner/loser/skip */
  role: 'winner' | 'loser' | 'skip';
  /** 需要你执行的动作 */
  action: 'select' | 'pick' | 'return' | 'wait';
  /** 抗供触发 */
  antiTribute: boolean;
}

export interface ServerTributeResult {
  type: 'SERVER_TRIBUTE_RESULT';
  records: TributeRecord[];
  seats: SeatInfo[];
}

export interface ServerStateSnapshot {
  type: 'SERVER_STATE_SNAPSHOT';
  hand: Card[];
  seats: SeatInfo[];
  phase: GamePhase;
  currentSeatIndex: number;
  lastPlay: {
    seatIndex: number;
    cards: Card[];
    pattern: PatternResult;
  } | null;
}

export interface ServerRoomCreated {
  type: 'SERVER_ROOM_CREATED';
  roomId: string;
  seats: SeatInfo[];
}

export interface ServerPlayerJoined {
  type: 'SERVER_PLAYER_JOINED';
  seat: SeatInfo;
  seats: SeatInfo[];
}

export interface ServerError {
  type: 'SERVER_ERROR';
  message: string;
}

/** 所有服务端消息 */
export type ServerMessage =
  | ServerGameStart
  | ServerPhaseChange
  | ServerLiberationPrompt
  | ServerLiberated
  | ServerLiberationDeclined
  | ServerYourTurn
  | ServerTurnChanged
  | ServerTrickReset
  | ServerPlayerPlayed
  | ServerPlayerPassed
  | ServerPlayError
  | ServerBomb3Triggered
  | ServerBomb3Decision
  | ServerFollowBomb3Waiting
  | ServerFollowBomb3Decision
  | ServerFollowBomb3Result
  | ServerFollowBomb3Settled
  | ServerFactionRevealed
  | ServerIdentityHint
  | ServerPlayerFinished
  | ServerRoundEnd
  | ServerTributePhase
  | ServerTributeResult
  | ServerStateSnapshot
  | ServerRoomCreated
  | ServerPlayerJoined
  | ServerError;

// ==================== 消息处理接口 ====================

/** 客户端消息处理器 */
export interface ClientMessageHandler {
  onMessage(message: ServerMessage): void;
}

/** 服务端消息处理器 */
export interface ServerMessageHandler {
  onMessage(seatIndex: number, message: ClientMessage): void;
}

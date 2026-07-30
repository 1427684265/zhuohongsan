/**
 * 捉红三 - 共享类型定义
 * 客户端和服务端共用的所有类型
 */

// ==================== 基础牌型 ====================

/** 花色 */
export enum Suit {
  Spade = 'spade',      // 黑桃 ♠
  Heart = 'heart',      // 红桃 ♥
  Diamond = 'diamond',  // 方块 ♦
  Club = 'club',        // 梅花 ♣
  Joker = 'joker',      // 王牌
}

/** 是否为红色花色 */
export function isRedSuit(suit: Suit): boolean {
  return suit === Suit.Heart || suit === Suit.Diamond;
}

/** 是否为黑色花色 */
export function isBlackSuit(suit: Suit): boolean {
  return suit === Suit.Spade || suit === Suit.Club;
}

/** 点数（2-14，其中 14=4 的特殊高点数值用于比较，实际点数见 Rank） */
export enum Rank {
  Five = 5,
  Six = 6,
  Seven = 7,
  Eight = 8,
  Nine = 9,
  Ten = 10,
  Jack = 11,
  Queen = 12,
  King = 13,
  Ace = 14,
  Two = 15,
  Three = 16,
  Four = 17,         // 4 是特殊高点数
  SmallJoker = 18,   // 小王
  BigJoker = 19,     // 大王
}

/** 获取点数的显示名称 */
export function rankDisplayName(rank: Rank): string {
  const names: Record<number, string> = {
    [Rank.Five]: '5', [Rank.Six]: '6', [Rank.Seven]: '7',
    [Rank.Eight]: '8', [Rank.Nine]: '9', [Rank.Ten]: '10',
    [Rank.Jack]: 'J', [Rank.Queen]: 'Q', [Rank.King]: 'K',
    [Rank.Ace]: 'A', [Rank.Two]: '2', [Rank.Three]: '3',
    [Rank.Four]: '4', [Rank.SmallJoker]: '小王', [Rank.BigJoker]: '大王',
  };
  return names[rank] ?? String(rank);
}

/** 获取花色的显示符号 */
export function suitSymbol(suit: Suit): string {
  const symbols: Record<Suit, string> = {
    [Suit.Spade]: '♠', [Suit.Heart]: '♥',
    [Suit.Diamond]: '♦', [Suit.Club]: '♣',
    [Suit.Joker]: '🃏',
  };
  return symbols[suit];
}

// ==================== 牌 & 牌组 ====================

/** 一张扑克牌 */
export interface Card {
  suit: Suit;
  rank: Rank;
  /** 唯一标识 ID（0-53） */
  id: number;
}

/** 判断两张牌是否相同（比 id） */
export function isSameCard(a: Card, b: Card): boolean {
  return a.id === b.id;
}

/** 判断牌组是否包含某张牌 */
export function handContains(hand: Card[], card: Card): boolean {
  return hand.some(c => c.id === card.id);
}

/** 从牌组中移除指定牌，返回新牌组 */
export function removeCards(hand: Card[], cards: Card[]): Card[] {
  const removeIds = new Set(cards.map(c => c.id));
  return hand.filter(c => !removeIds.has(c.id));
}

// ==================== 牌型（出牌组合） ====================

/** 出牌牌型 */
export enum CardPattern {
  Invalid = 'invalid',       // 非法牌型
  Single = 'single',         // 单张
  Pair = 'pair',             // 对子
  Triple = 'triple',         // 三张（非炸弹）
  Bomb3 = 'bomb3',           // 3张炸弹
  Bomb4 = 'bomb4',           // 4张炸弹
  SuperBomb = 'superBomb',   // 5张4超级炸弹（万能红桃3+4张4）
  Rocket = 'rocket',         // 王炸（大小王）
}

/** 牌型识别结果 */
export interface PatternResult {
  pattern: CardPattern;
  /** 用于比较的主点数（炸弹/单张的点数） */
  mainRank: Rank;
  /** 是否是炸弹类牌型 */
  isBomb: boolean;
  /** 炸弹等级（用于跨类型比较）：0=非炸弹, 1=Bomb3, 2=Bomb4, 3=SuperBomb, 4=Rocket */
  bombLevel: number;
}

// ==================== 阵营 ====================

/** 阵营 */
export enum Faction {
  Unknown = 'unknown',     // 未知（未揭示）
  RedSolo = 'redSolo',     // 独红（1V多）
  RedTeam = 'redTeam',     // 红方（2V2中的红方）
  BlackTeam = 'blackTeam', // 黑方
}

/** 是否为红方阵营 */
export function isRedFaction(faction: Faction): boolean {
  return faction === Faction.RedSolo || faction === Faction.RedTeam;
}

// ==================== 游戏阶段 ====================

/** 游戏阶段 */
export enum GamePhase {
  Waiting = 'waiting',           // 等待开始
  Dealing = 'dealing',           // 发牌中
  Liberation = 'liberation',     // 红5解放决策阶段
  FirstPlay = 'firstPlay',       // 首轮出牌（强制红5）
  Playing = 'playing',           // 正常出牌阶段
  Bomb3Decision = 'bomb3Decision', // 爆3决策中
  RoundEnd = 'roundEnd',         // 本局结束
  Tribute = 'tribute',           // 供牌结算阶段
  GameOver = 'gameOver',         // 游戏结束
}

/** 当前轮到的玩家需要做的动作类型 */
export enum ActionType {
  PlayCards = 'playCards',           // 出牌
  Pass = 'pass',                     // 过牌（或自由出牌）
  LiberateDecision = 'liberateDecision', // 决定是否解放红5
  Bomb3Decision = 'bomb3Decision',   // 决定是否爆3
  FollowBomb3 = 'followBomb3',       // 方块3持有者决定是否跟报
  TributeSelect = 'tributeSelect',   // 输家选上供牌
  TributePick = 'tributePick',       // 赢家选贡牌
  ReturnTribute = 'returnTribute',   // 赢家返供
}

// ==================== 玩家动作 ====================

/** 玩家出牌动作 */
export interface PlayCardsAction {
  type: ActionType.PlayCards;
  cards: Card[];
}

/** 过牌动作 */
export interface PassAction {
  type: ActionType.Pass;
}

/** 解放决策动作 */
export interface LiberateAction {
  type: ActionType.LiberateDecision;
  liberate: boolean;
}

/** 爆3决策动作 */
export interface Bomb3Action {
  type: ActionType.Bomb3Decision;
  bomb3: boolean;
}

/** 跟报决策动作 */
export interface FollowBomb3Action {
  type: ActionType.FollowBomb3;
  follow: boolean;
}

/** 上供选牌动作 */
export interface TributeSelectAction {
  type: ActionType.TributeSelect;
  card: Card;
}

/** 选贡牌动作 */
export interface TributePickAction {
  type: ActionType.TributePick;
  card: Card;
}

/** 返供选牌动作 */
export interface ReturnTributeAction {
  type: ActionType.ReturnTribute;
  card: Card;
}

/** 所有玩家动作联合类型 */
export type PlayerAction =
  | PlayCardsAction
  | PassAction
  | LiberateAction
  | Bomb3Action
  | FollowBomb3Action
  | TributeSelectAction
  | TributePickAction
  | ReturnTributeAction;

// ==================== 游戏结果 ====================

/** 对局结果 */
export interface RoundResult {
  /** 出完牌的排名顺序（座位号数组，先出完在前） */
  rankings: number[];
  /** 获胜阵营 */
  winner: Faction | 'draw';
  /** 是否为独红对局 */
  isSolo: boolean;
}

/** 供牌动作 */
export interface TributeRecord {
  fromSeat: number;
  toSeat: number;
  tributeCard: Card;
  returnCard?: Card;
}

// ==================== 座位 & 玩家 ====================

/** 座位信息（公开给客户端的） */
export interface SeatInfo {
  seatIndex: number;
  isAI: boolean;
  name: string;
  handCount: number;       // 手牌数量（其他玩家不可见具体牌）
  faction: Faction;        // 阵营（可能为 Unknown）
  isEliminated: boolean;   // 是否已出完牌
  finishRank?: number;     // 完成名次（1-4）
}

/** 玩家自己的完整手牌视图 */
export interface PlayerView {
  seatIndex: number;
  hand: Card[];
  seats: SeatInfo[];
  phase: GamePhase;
}

// ==================== 游戏状态快照（可序列化） ====================

/** 完整游戏状态（服务端用，可序列化） */
export interface GameState {
  /** 当前阶段 */
  phase: GamePhase;
  /** 玩家数量 */
  playerCount: number;
  /** 当前出牌玩家座位号 */
  currentSeatIndex: number;
  /** 上一轮出牌记录 */
  lastPlay: {
    seatIndex: number;
    cards: Card[];
    pattern: PatternResult;
  } | null;
  /** 连续过牌次数 */
  passCount: number;
  /** 所有玩家手牌 */
  hands: Card[][];
  /** 各玩家阵营 */
  factions: Faction[];
  /** 是否已解放红5 */
  liberated: boolean;
  /** 是否已经出过牌（判断首轮） */
  hasPlayedBefore: boolean;
  /** 爆3是否已使用 */
  bomb3Used: boolean;
  /** 红桃3万能化标记（爆3后） */
  heart3IsWild: boolean;
  /** 跟报的玩家座位号（-1表示无人跟报） */
  followBomb3Seat: number;
  /** 出牌历史记录 */
  playHistory: TurnRecord[];
  /** 出完牌排名 */
  rankings: number[];
  /** 已揭示的身份线索 */
  identityHints: IdentityHint[];
}

/** 单回合记录 */
export interface TurnRecord {
  seatIndex: number;
  cards: Card[];           // 空数组=过牌
  pattern: PatternResult | null;
  timestamp: number;
}

/** 身份推理线索 */
export interface IdentityHint {
  seatIndex: number;
  reason: string;          // 推理原因
  inferredFaction: Faction;
}

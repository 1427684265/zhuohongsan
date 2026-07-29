/**
 * 捉红三 - 胜负判定规则
 */

import type { RoundResult } from '../../shared/types';
import { Faction } from '../../shared/types';

/**
 * 2V2 胜负判定
 * @param rankings 出完牌的排名顺序（座位号数组）
 * @param factions 各玩家阵营
 * @returns 获胜阵营或平局
 */
export function judge2v2Result(rankings: number[], factions: Faction[]): Faction | 'draw' {
  if (rankings.length < 2) return 'draw';

  // 找出红方两名玩家的名次
  const redRanks: number[] = [];
  const blackRanks: number[] = [];

  for (let i = 0; i < rankings.length; i++) {
    const seatIndex = rankings[i];
    const rank = i + 1; // 名次从1开始
    if (factions[seatIndex] === Faction.RedTeam) {
      redRanks.push(rank);
    } else {
      blackRanks.push(rank);
    }
  }

  // 红方名次组合判定
  // 1+2 或 1+3 → 红方胜
  if (redRanks.includes(1) && (redRanks.includes(2) || redRanks.includes(3))) {
    return Faction.RedTeam;
  }

  // 黑方名次组合判定
  // 1+2 或 1+3 → 黑方胜
  if (blackRanks.includes(1) && (blackRanks.includes(2) || blackRanks.includes(3))) {
    return Faction.BlackTeam;
  }

  // 一方第一+第四 → 平局
  if (redRanks.includes(1) && redRanks.includes(4)) {
    return 'draw';
  }
  if (blackRanks.includes(1) && blackRanks.includes(4)) {
    return 'draw';
  }

  return 'draw';
}

/**
 * 独红 1V多 胜负判定
 * @param rankings 出完牌的排名顺序
 * @param soloSeat 独红玩家座位号
 * @returns 获胜阵营
 */
export function judgeSoloResult(rankings: number[], soloSeat: number): Faction | 'draw' {
  const soloRank = rankings.indexOf(soloSeat) + 1; // 独红玩家名次

  // 独红名次 1/2/3 → 独红胜
  if (soloRank >= 1 && soloRank <= 3) {
    return Faction.RedSolo;
  }

  // 独红最后一名（第4名）→ 黑方胜
  if (soloRank === 4) {
    return Faction.BlackTeam;
  }

  // 少于4人时，独红最后一名 → 黑方胜
  if (soloRank === rankings.length) {
    return Faction.BlackTeam;
  }

  return Faction.RedSolo;
}

/**
 * 综合胜负判定
 */
export function judgeGameResult(
  rankings: number[],
  factions: Faction[],
  isSolo: boolean,
  soloSeat: number
): RoundResult {
  let winner: Faction | 'draw';

  if (isSolo) {
    winner = judgeSoloResult(rankings, soloSeat);
  } else {
    winner = judge2v2Result(rankings, factions);
  }

  return {
    rankings,
    winner,
    isSolo,
  };
}

/**
 * 检查游戏是否结束（所有玩家都出完牌）
 */
export function isGameOver(hands: Card[][]): boolean {
  return hands.every(hand => hand.length === 0);
}

/**
 * 计算剩余未完成玩家数量
 */
export function getActivePlayerCount(hands: Card[][]): number {
  return hands.filter(hand => hand.length > 0).length;
}

// Import Card for type reference
import type { Card } from '../../shared/types';

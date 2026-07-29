/**
 * 捉红三 - 应用入口
 */

import { LocalTransport } from './server/transport/local-transport';
import { Room } from './server/room/room';
import { ActionDispatcher } from './server/room/human-seat';
import type { ActionRequest } from './server/room/seat';
import type { Card, SeatInfo, PatternResult } from './shared/types';
import { ActionType, Suit, Rank } from './shared/types';
import { cardToString } from './shared/card';

// ===== 游戏状态 =====
let transport: LocalTransport;
let room: Room;
let dispatcher: ActionDispatcher;

let myHand: Card[] = [];
let mySeatIndex = 0;
let seats: SeatInfo[] = [];
let selectedCards: Card[] = [];
// 每个玩家最后出的牌
let lastPlaysBySeat: Map<number, { cards: Card[]; pattern: PatternResult }> = new Map();
let canPassNow = false;
let logs: string[] = [];
const TOTAL_PLAYERS = 4; // 捉红三必须是4人游戏
let isWaitingForAction = false;
let currentTurnSeat = -1;

// ===== 日志 =====
function addLog(text: string) {
  logs.push(`<span style="color:#999">[${new Date().toLocaleTimeString()}]</span> ${text}`);
  if (logs.length > 80) logs.shift();
}

// ===== 渲染 =====
function renderAll() {
  renderOpponents();
  renderMyHand();
  renderLog();
  renderButtons();
  renderLastPlay();
  updatePhaseInfo();
}

function updatePhaseInfo() {
  const el = document.getElementById('phaseInfo');
  if (!el) return;
  if (currentTurnSeat >= 0) {
    el.textContent = currentTurnSeat === mySeatIndex ? '🎯 你的回合' : `⏳ 座位${currentTurnSeat + 1}的回合`;
  }
}

function renderOpponents() {
  // 座位布局：玩家在下方(seat 0)，其他3人分别在左、上、右
  const positions: Record<number, string> = { 1: 'seat-left', 2: 'seat-top', 3: 'seat-right' };
  const playedIds: Record<number, string> = { 1: 'played-left', 2: 'played-top', 3: 'played-right' };
  
  for (const seat of seats) {
    if (seat.seatIndex === mySeatIndex) continue;
    const posClass = positions[seat.seatIndex] || 'seat-top';
    const el = document.getElementById(posClass);
    if (!el) continue;
    
    const isActive = currentTurnSeat === seat.seatIndex && !seat.isEliminated;
    const playedId = playedIds[seat.seatIndex] || 'played-top';
    
    // 保留出牌区域，只更新对手信息
    el.innerHTML = `
      <div class="opponent ${seat.isEliminated ? 'eliminated' : ''} ${isActive ? 'active' : ''}">
        <div class="name">${seat.name}${seat.isAI ? ' 🤖' : ' 👤'}</div>
        <div class="card-count">${seat.isEliminated ? '✅' : seat.handCount + '张'}</div>
        <div class="faction">${factionText(seat.faction as string)}</div>
        ${seat.finishRank ? `<div class="rank">🏅 第${seat.finishRank}名</div>` : ''}
      </div>
      <div class="played-cards" id="${playedId}"></div>
    `;
  }
}

function renderMyHand(dealing = false) {
  const el = document.getElementById('myHand');
  const countEl = document.getElementById('myCardCount');
  if (!el) return;
  if (countEl) countEl.textContent = `手牌: ${myHand.length}张`;

  el.innerHTML = myHand.map((card, i) => {
    const sel = selectedCards.some(c => c.id === card.id);
    const dealClass = dealing ? 'dealing' : '';
    const delay = dealing ? `animation-delay: ${i * 0.05}s` : '';
    return `
      <div class="card ${cardCSS(card)} ${sel ? 'selected' : ''} ${dealClass}"
           style="${delay}"
           onclick="window.cardClick(${card.id})">
        <div class="suit">${suitSym(card.suit)}</div>
        <div class="rank-text">${rankTxt(card.rank)}</div>
      </div>
    `;
  }).join('');
}

function renderLog() {
  const el = document.getElementById('logArea');
  if (!el) return;
  el.innerHTML = logs.map(l => `<div class="log-entry">${l}</div>`).join('');
  el.scrollTop = el.scrollHeight;
}

function renderButtons() {
  const play = document.getElementById('btnPlay') as HTMLButtonElement;
  const pass = document.getElementById('btnPass') as HTMLButtonElement;
  if (!play || !pass) return;

  if (isWaitingForAction && currentTurnSeat === mySeatIndex) {
    play.style.display = '';
    play.disabled = selectedCards.length === 0;
    pass.style.display = canPassNow ? '' : 'none';
    pass.disabled = !canPassNow;
  } else {
    play.style.display = 'none';
    pass.style.display = 'none';
  }
}

function renderLastPlay() {
  // 清除所有出牌区域
  const playedAreas = ['played-top', 'played-left', 'played-right', 'played-bottom'];
  playedAreas.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = '';
  });
  
  // 渲染每个玩家的出牌
  for (const [seatIndex, playInfo] of lastPlaysBySeat) {
    if (!playInfo || playInfo.cards.length === 0) continue;
    
    let targetId: string;
    if (seatIndex === mySeatIndex) {
      targetId = 'played-bottom';
    } else {
      const positions: Record<number, string> = { 1: 'played-left', 2: 'played-top', 3: 'played-right' };
      targetId = positions[seatIndex] || 'played-top';
    }
    
    const el = document.getElementById(targetId);
    if (el) {
      el.innerHTML = playInfo.cards.map(c =>
        `<div class="card ${cardCSS(c)}">
          <div class="suit">${suitSym(c.suit)}</div>
          <div class="rank-text">${rankTxt(c.rank)}</div>
        </div>`
      ).join('');
    }
  }
}

// ===== 消息处理 =====
function onServerMessage(msg: any) {
  switch (msg.type) {
    case 'SERVER_GAME_START':
      mySeatIndex = msg.seatIndex;
      myHand = [...msg.hand];
      seats = msg.seats.map((s: any) => ({ ...s }));
      addLog(`🎮 游戏开始！你是 <b>座位${mySeatIndex + 1}</b>（4人对局）`);
      addLog(`🃏 你的手牌 <b>${myHand.length}张</b>`);
      addLog(`&nbsp;&nbsp;${myHand.map(cardToString).join(' ')}`);
      renderMyHand(true); // 发牌动画
      renderOpponents();
      renderLog();
      break;

    case 'SERVER_LIBERATION_PROMPT':
      if (msg.hasChoice) {
        addLog('❓ 你是否 <b>解放红5</b>？（移除全场所有5）');
        showBtns(['btnLiberate', 'btnNoLiberate']);
        setText('❓ 是否解放红5？');
        isWaitingForAction = true;
      }
      renderAll();
      break;

    case 'SERVER_LIBERATED':
      seats = msg.seats.map((s: any) => ({ ...s }));
      myHand = myHand.filter(c => c.rank !== Rank.Five);
      addLog(`✅ <b>红5解放</b>！移除了${msg.removedCards.length}张5`);
      renderAll();
      break;

    case 'SERVER_YOUR_TURN':
      canPassNow = msg.canPass;
      // 新一轮时清除所有出牌显示
      if (!msg.lastPlay) {
        lastPlaysBySeat.clear();
      }
      isWaitingForAction = true;
      currentTurnSeat = mySeatIndex;

      if (msg.mustInclude) {
        addLog(`🎯 轮到你出牌（必须包含 <b style="color:#dc2626">${cardToString(msg.mustInclude)}</b>）`);
      } else if (msg.canPass) {
        addLog('🎯 轮到你出牌（可以过牌）');
      } else {
        addLog('🎯 轮到你 <b>自由出牌</b>');
      }
      if (msg.lastPlay) {
        addLog(`&nbsp;&nbsp;上一手：座位${msg.lastPlay.seatIndex + 1} 出了 ${msg.lastPlay.cards.map(cardToString).join(' ')}`);
        lastPlaysBySeat.set(msg.lastPlay.seatIndex, { cards: msg.lastPlay.cards, pattern: msg.lastPlay.pattern });
      }
      renderLastPlay();
      renderAll();
      break;

    case 'SERVER_PLAYER_PLAYED': {
      const seatName = msg.seatIndex === mySeatIndex ? '你' : `座位${msg.seatIndex + 1}`;
      if (msg.seatIndex !== mySeatIndex) {
        addLog(`👤 ${seatName} 出了：<b>${msg.cards.map(cardToString).join(' ')}</b>（剩${msg.handCount}张）`);
      } else {
        const ids = new Set(msg.cards.map((c: Card) => c.id));
        myHand = myHand.filter(c => !ids.has(c.id));
        selectedCards = [];
      }
      const si = seats.findIndex(s => s.seatIndex === msg.seatIndex);
      if (si >= 0) seats[si].handCount = msg.handCount;
      lastPlaysBySeat.set(msg.seatIndex, { cards: msg.cards, pattern: msg.pattern });
      currentTurnSeat = msg.seatIndex;
      renderLastPlay();
      renderAll();
      break;
    }

    case 'SERVER_PLAYER_PASSED': {
      const pn = msg.seatIndex === mySeatIndex ? '你' : `座位${msg.seatIndex + 1}`;
      addLog(`👤 ${pn} 过牌`);
      break;
    }

    case 'SERVER_PLAY_ERROR':
      addLog(`❌ <span style="color:#f56565">出牌错误：${msg.message}</span>`);
      break;

    case 'SERVER_BOMB3_TRIGGERED':
      addLog(`💥 <b style="color:#d69e2e">爆3！</b>座位${msg.seatIndex + 1} 红桃3变为万能牌！`);
      break;

    case 'SERVER_BOMB3_DECISION':
      if (msg.needDecision) {
        addLog('❓ 请选择：爆3 或 不爆3');
        showBtns(['btnBomb3', 'btnNoBomb3']);
        setText('💥 是否爆3？');
        isWaitingForAction = true;
      }
      renderAll();
      break;

    case 'SERVER_FOLLOW_BOMB3_DECISION':
      if (msg.needDecision) {
        addLog('❓ 红桃3玩家已爆3！你是否跟报？（跟报将公开红方身份）');
        showBtns(['btnFollow', 'btnNoFollow']);
        setText('🤝 是否跟报？');
        isWaitingForAction = true;
      }
      renderAll();
      break;

    case 'SERVER_FOLLOW_BOMB3_RESULT':
      addLog(msg.followed
        ? `🤝 座位${msg.seatIndex + 1} <b>跟报</b>！公开红方身份`
        : `🤫 座位${msg.seatIndex + 1} 不跟报`);
      break;

    case 'SERVER_IDENTITY_HINT':
      addLog(`🔍 身份推理：座位${msg.hint.seatIndex + 1} <b>${msg.hint.reason}</b>`);
      break;

    case 'SERVER_FACTION_REVEALED':
      seats = msg.seats.map((s: any) => ({ ...s }));
      renderAll();
      break;

    case 'SERVER_PLAYER_FINISHED': {
      const fn = msg.seatIndex === mySeatIndex ? '你' : `座位${msg.seatIndex + 1}`;
      addLog(`🏆 <b>${fn}</b> 出完牌！<b>第${msg.rank}名</b>`);
      const fi = seats.findIndex(s => s.seatIndex === msg.seatIndex);
      if (fi >= 0) {
        seats[fi].isEliminated = true;
        seats[fi].finishRank = msg.rank;
        seats[fi].handCount = 0;
      }
      renderAll();
      break;
    }

    case 'SERVER_ROUND_END': {
      seats = msg.seats.map((s: any) => ({ ...s }));
      isWaitingForAction = false;
      currentTurnSeat = -1;
      const w = msg.result.winner;
      const txt = w === 'draw' ? '平局！' :
        w === 'redSolo' ? '🔴 独红胜利！' :
        w === 'redTeam' ? '🔴 红方胜利！' : '⚫ 黑方胜利！';
      addLog(`<br>${'═'.repeat(15)}`);
      addLog(`<b style="color:#ffd700;font-size:14px">${txt}</b>`);
      addLog(`排名：${msg.result.rankings.map((s: number) => `座位${s + 1}`).join(' > ')}`);
      addLog(`${'═'.repeat(15)}<br>`);
      document.getElementById('resultTitle')!.textContent = txt;
      document.getElementById('resultDetail')!.textContent =
        `排名：${msg.result.rankings.map((s: number) => `座位${s + 1}`).join(' > ')}`;
      document.getElementById('resultModal')!.classList.remove('hidden');
      renderAll();
      break;
    }

    case 'SERVER_TRIBUTE_PHASE':
      if (msg.antiTribute) addLog('🛡️ <b>抗供触发！</b>所有输家免供！');
      break;
  }
}

// ===== 辅助 =====
function suitSym(s: string) {
  return { spade: '♠', heart: '♥', diamond: '♦', club: '♣', joker: '🃏' }[s] ?? s;
}
function rankTxt(r: number) {
  return { 5:'5',6:'6',7:'7',8:'8',9:'9',10:'10',11:'J',12:'Q',13:'K',14:'A',15:'2',16:'3',17:'4',18:'小王',19:'大王' }[r] ?? String(r);
}
function cardCSS(c: Card) {
  if (c.suit === Suit.Joker) return c.rank === Rank.BigJoker ? 'joker-red' : 'joker-black';
  return (c.suit === Suit.Heart || c.suit === Suit.Diamond) ? 'red' : 'black';
}
function factionText(f: string) {
  return { unknown: '❓ ???', redSolo: '🔴 独红', redTeam: '🔴 红方', blackTeam: '⚫ 黑方' }[f] ?? f;
}
function hideAllBtns() {
  ['btnLiberate','btnNoLiberate','btnBomb3','btnNoBomb3','btnFollow','btnNoFollow']
    .forEach(id => document.getElementById(id)?.classList.add('hidden'));
}
function showBtns(ids: string[]) {
  hideAllBtns();
  ids.forEach(id => document.getElementById(id)?.classList.remove('hidden'));
}
function setText(t: string) {
  const el = document.getElementById('currentAction');
  if (el) el.textContent = t;
}

// ===== 全局交互 =====

(window as any).toggleLog = () => {
  const logArea = document.getElementById('logArea');
  const toggleBtn = document.querySelector('.log-toggle') as HTMLButtonElement;
  if (logArea && toggleBtn) {
    logArea.classList.toggle('collapsed');
    toggleBtn.textContent = logArea.classList.contains('collapsed') ? '📋 日志 ▶' : '📋 日志 ▼';
  }
};

(window as any).startGame = async () => {
  document.getElementById('startScreen')!.classList.add('hidden');
  document.body.classList.add('game-started');

  transport = new LocalTransport();
  dispatcher = new ActionDispatcher();

  transport.onServerMessage(onServerMessage);

  dispatcher.setOnActionNeeded((request: ActionRequest) => {
    handleActionRequest(request);
  });

  room = new Room('LOCAL', transport, {
    playerCount: TOTAL_PLAYERS,
    humanCount: 1,
    aiDifficulty: 'normal',
  }, dispatcher);

  addLog('⏳ 游戏初始化中...');
  renderAll();

  try {
    await room.startGame();
  } catch (e: any) {
    addLog(`❌ 错误：${e.message}`);
    console.error(e);
    renderLog();
  }
};

function handleActionRequest(request: ActionRequest) {
  hideAllBtns();
  isWaitingForAction = true;

  switch (request.type) {
    case ActionType.PlayCards: {
      const params = request.params ?? {};
      canPassNow = params.canPass as boolean ?? false;
      currentTurnSeat = mySeatIndex;
      setText('🎯 请选牌出牌');
      renderAll();
      break;
    }
    case ActionType.LiberateDecision:
      showBtns(['btnLiberate', 'btnNoLiberate']);
      setText('❓ 是否解放红5？');
      break;
    case ActionType.Bomb3Decision:
      showBtns(['btnBomb3', 'btnNoBomb3']);
      setText('💥 是否爆3？');
      break;
    case ActionType.FollowBomb3:
      showBtns(['btnFollow', 'btnNoFollow']);
      setText('🤝 是否跟报？');
      break;
  }
}

(window as any).cardClick = (cardId: number) => {
  if (!isWaitingForAction) return;
  const card = myHand.find(c => c.id === cardId);
  if (!card) return;
  const idx = selectedCards.findIndex(c => c.id === cardId);
  if (idx >= 0) {
    selectedCards.splice(idx, 1);
  } else {
    selectedCards.push(card);
  }
  renderMyHand();
  renderButtons();
  renderLastPlay();
};

(window as any).playCards = () => {
  if (!dispatcher.hasPendingAction()) return;
  if (selectedCards.length === 0) {
    addLog('⚠️ 请先选择要打出的牌');
    renderLog();
    return;
  }
  hideAllBtns();
  isWaitingForAction = false;
  setText('⏳ 等待...');
  renderButtons();
  renderLastPlay();

  dispatcher.submitAction({
    type: ActionType.PlayCards,
    cards: [...selectedCards],
  });
  selectedCards = [];
};

(window as any).passCards = () => {
  if (!dispatcher.hasPendingAction() || !canPassNow) return;
  hideAllBtns();
  isWaitingForAction = false;
  setText('⏳ 等待...');
  renderButtons();
  renderLastPlay();

  dispatcher.submitAction({ type: ActionType.Pass });
  selectedCards = [];
};

(window as any).chooseLiberate = (liberate: boolean) => {
  if (!dispatcher.hasPendingAction()) return;
  hideAllBtns();
  isWaitingForAction = false;
  setText('⏳ 等待...');
  renderButtons();
  renderLastPlay();
  dispatcher.submitAction({ type: ActionType.LiberateDecision, liberate });
};

(window as any).chooseBomb3 = (bomb3: boolean) => {
  if (!dispatcher.hasPendingAction()) return;
  hideAllBtns();
  isWaitingForAction = false;
  setText('⏳ 等待...');
  renderButtons();
  renderLastPlay();
  dispatcher.submitAction({ type: ActionType.Bomb3Decision, bomb3 });
};

(window as any).chooseFollow = (follow: boolean) => {
  if (!dispatcher.hasPendingAction()) return;
  hideAllBtns();
  isWaitingForAction = false;
  setText('⏳ 等待...');
  renderButtons();
  renderLastPlay();
  dispatcher.submitAction({ type: ActionType.FollowBomb3, follow });
};

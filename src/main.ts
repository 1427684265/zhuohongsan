/**
 * 捉红三 - 应用入口（含发牌动画 & 出牌动画）
 */

import { LocalTransport } from './server/transport/local-transport';
import { Room } from './server/room/room';
import { ActionDispatcher } from './server/room/human-seat';
import type { ActionRequest } from './server/room/seat';
import type { Card, SeatInfo, PatternResult } from './shared/types';
import { ActionType, Suit, Rank, Faction } from './shared/types';
import { cardToString } from './shared/card';

// ===== 游戏状态 =====
let transport: LocalTransport;
let room: Room;
let dispatcher: ActionDispatcher;

let myHand: Card[] = [];
let mySeatIndex = 0;
let seats: SeatInfo[] = [];
let selectedCards: Card[] = [];
let lastPlaysBySeat: Map<number, { cards: Card[]; pattern: PatternResult }> = new Map();
let passedSeats: Set<number> = new Set();
let factionHintsBySeat: Map<number, Faction> = new Map();
let canPassNow = false;
let logs: string[] = [];
let isWaitingForAction = false;
let currentTurnSeat = -1;
let turnDeadlineAt: number | null = null;
let turnTimerId: number | null = null;
const renderedPlayZoneSignatures = new Map<TablePosition, string>();

const TOTAL_PLAYERS = 4;

type TablePosition = 'bottom' | 'left' | 'top' | 'right';

// 座位号按逆时针递增：自己 → 右侧 → 顶部 → 左侧。
// 无论本地玩家的绝对 seatIndex 是多少，都固定显示在底部。
const RELATIVE_POSITIONS: TablePosition[] = ['bottom', 'right', 'top', 'left'];
const ANIM_MAP: Record<string, string> = { top: 'slide-top', left: 'slide-left', right: 'slide-right' };
function getTablePosition(seatIndex: number): TablePosition {
  const offset = (seatIndex - mySeatIndex + TOTAL_PLAYERS) % TOTAL_PLAYERS;
  return RELATIVE_POSITIONS[offset] ?? 'top';
}

function renderFaction(seat: SeatInfo, position: TablePosition): void {
  const badge = document.getElementById(`faction-${position}`);
  if (!badge) return;

  const faction = seat.faction !== Faction.Unknown ? seat.faction : factionHintsBySeat.get(seat.seatIndex);
  const presentation: Record<string, { text: string; className: string }> = {
    [Faction.RedSolo]: { text: '独红', className: 'solo' },
    [Faction.RedTeam]: { text: '红方', className: 'red' },
    [Faction.BlackTeam]: { text: '黑方', className: 'black' },
  };
  const item = faction ? presentation[faction] : undefined;
  if (!item) {
    badge.textContent = '';
    badge.className = 'faction-badge hidden';
    return;
  }
  badge.textContent = item.text;
  badge.className = `faction-badge ${item.className}`;
}

// ===== 工具函数 =====
function suitSym(s: string) {
  return ({ spade:'♠', heart:'♥', diamond:'♦', club:'♣', joker:'🃏' } as any)[s] ?? s;
}
function rankTxt(r: number): string {
  return ({ 5:'5',6:'6',7:'7',8:'8',9:'9',10:'10',11:'J',12:'Q',13:'K',14:'A',15:'2',16:'3',17:'4',18:'小王',19:'大王' } as any)[r] ?? String(r);
}
function cardCls(c: Card): string {
  if (c.suit === Suit.Joker) return c.rank === Rank.BigJoker ? 'joker-red' : 'joker-black';
  return (c.suit === Suit.Heart || c.suit === Suit.Diamond) ? 'red' : 'black';
}

// 手牌排序：从左到右按牌力由大到小，规则牌不改变视觉排序。
function sortHand(hand: Card[]): Card[] {
  return [...hand].sort((a, b) => {
    if (a.rank !== b.rank) return b.rank - a.rank;
    const suitOrder: Record<string, number> = {
      club: 0,
      spade: 1,
      diamond: 2,
      heart: 3,
      joker: 4,
    };
    return (suitOrder[b.suit] ?? 0) - (suitOrder[a.suit] ?? 0);
  });
}
function cardHTML(c: Card, extraClass = ''): string {
  const cls = cardCls(c);
  const rank = rankTxt(c.rank);
  const suit = suitSym(c.suit);
  return `<div class="card ${cls} ${extraClass}">
    <div class="corner-tl"><div class="c-rank">${rank}</div><div class="c-suit">${suit}</div></div>
    <div class="center-suit">${suit}</div>
  </div>`;
}

// ===== 日志 =====
function addLog(text: string) {
  logs.push(`<span style="color:#94a3b8">[${new Date().toLocaleTimeString()}]</span> ${text}`);
  if (logs.length > 80) logs.shift();
  const el = document.getElementById('logArea');
  if (el) {
    el.innerHTML = logs.map(l => `<div class="log-entry">${l}</div>`).join('');
    el.scrollTop = el.scrollHeight;
  }
}

// ===== 发牌动画 & 手牌渲染 =====
function renderMyHand(dealing = false) {
  const el = document.getElementById('myHand');
  const countEl = document.getElementById('myCardCount');
  const badge = document.getElementById('myBadge');
  if (!el) return;
  if (countEl) countEl.textContent = String(myHand.length);
  if (badge) badge.classList.add('visible');

  const cardW = window.innerHeight < 510 ? 64 : 74;
  const containerW = el.parentElement?.clientWidth || window.innerWidth - 24;
  const n = myHand.length;
  // 默认错落堆叠 -24px
  let overlapMargin = -22;
  if (n > 1) {
    const totalNeeded = cardW + (n - 1) * (cardW + overlapMargin);
    if (totalNeeded > containerW) {
      overlapMargin = Math.max(-40, (containerW - cardW) / (n - 1) - cardW);
    }
  }

  const sortedHand = sortHand(myHand);

  el.innerHTML = sortedHand.map((card, i) => {
    const sel = selectedCards.some(c => c.id === card.id);
    const cls = cardCls(card);
    const rank = rankTxt(card.rank);
    const suit = suitSym(card.suit);
    // 固定倾斜 seed，避免抖动
    const rot = ((i * 7) % 5) - 2;
    const dealStyle = dealing
      ? `--dx:${(Math.random()-0.5)*120}px;--rot:${(Math.random()-0.5)*25}deg;--settle-rot:${rot}deg;animation-delay:${i*55}ms;`
      : `--settle-rot:${rot}deg;`;
    const marginStyle = i === 0 ? '' : `margin-left:${overlapMargin}px;`;
    return `<div class="card ${cls}${sel?' selected':''}${dealing?' dealing':''}" 
         style="${dealStyle}${marginStyle}z-index:${i+1};" 
         data-id="${card.id}"
         onclick="window.cardClick(${card.id})">
      <div class="corner-tl"><div class="c-rank">${rank}</div><div class="c-suit">${suit}</div></div>
      <div class="center-suit">${suit}</div>
    </div>`;
  }).join('');

  document.querySelectorAll<HTMLElement>('#myHand [data-id]').forEach(cardEl => {
    const id = Number(cardEl.dataset.id);
    if (selectedCards.some(c => c.id === id)) cardEl.classList.add('selected');
  });
}

// ===== 出牌动画 =====
function animatePlayCards(cardIds: number[], onDone: () => void) {
  const centerEl = document.getElementById('played-bottom') ?? document.getElementById('centerArea');
  if (!centerEl) { onDone(); return; }

  const centerRect = centerEl.getBoundingClientRect();
  const cx = centerRect.left + centerRect.width / 2;
  const cy = centerRect.top + centerRect.height / 2;

  const clones: HTMLElement[] = [];

  cardIds.forEach(id => {
    const src = document.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (!src) return;
    const rect = src.getBoundingClientRect();
    const clone = src.cloneNode(true) as HTMLElement;
    clone.style.cssText = `
      left:${rect.left}px;top:${rect.top}px;
      width:${rect.width}px;height:${rect.height}px;
      --tx:${cx - rect.left - rect.width / 2}px;
      --ty:${cy - rect.top - rect.height * 0.6}px;
    `;
    clone.className = `card ${src.className.replace('selected','').trim()} flying`;
    document.body.appendChild(clone);
    clones.push(clone);
  });

  const duration = 360;
  setTimeout(() => {
    clones.forEach(c => c.remove());
    onDone();
  }, duration);
}

// AI出牌动画（从对应方向弹入）
function animateAIPlay(pos: string, onDone: () => void) {
  setTimeout(onDone, 200);
}

// ===== 渲染四方出牌区 =====
function renderCenter() {
  renderCenterIncremental();
  return;
  /* Legacy full-table renderer retained below for reference only.
  (['bottom', 'left', 'top', 'right'] as TablePosition[]).forEach(pos => {
    const zone = document.getElementById(`played-${pos}`);
    if (zone) zone.innerHTML = '';
  });

  for (const [seatIndex, info] of lastPlaysBySeat) {
    const pos = getTablePosition(seatIndex);
    const zone = document.getElementById(`played-${pos}`);
    if (!zone) continue;
    const animCls = pos === 'bottom' ? 'pop-in' : (ANIM_MAP[pos] ?? 'pop-in');
    zone.innerHTML = `<div class="played-row">${info.cards.map((c, i) => {
      const r = rankTxt(c.rank);
      const s = suitSym(c.suit);
      return `<div class="card card-played ${cardCls(c)} ${animCls}" style="animation-delay:${i * 40}ms">
        <div class="corner-tl"><div class="c-rank">${r}</div><div class="c-suit">${s}</div></div>
        <div class="center-suit">${s}</div>
      </div>`;
    }).join('')}</div>`;
  }

  for (const seatIndex of passedSeats) {
    if (lastPlaysBySeat.has(seatIndex)) continue;
    const zone = document.getElementById(`played-${getTablePosition(seatIndex)}`);
    if (zone) zone.innerHTML = '<div class="pass-bubble">不出</div>';
  }
  */
}

function renderCenterIncremental(): void {
  (['bottom', 'left', 'top', 'right'] as TablePosition[]).forEach(pos => {
    const zone = document.getElementById(`played-${pos}`);
    if (!zone) return;

    const play = [...lastPlaysBySeat.entries()].find(([seatIndex]) => getTablePosition(seatIndex) === pos);
    const passSeat = [...passedSeats].find(seatIndex => getTablePosition(seatIndex) === pos);
    let signature = 'empty';
    let html = '';

    if (play) {
      const [seatIndex, info] = play;
      signature = `cards:${seatIndex}:${info.cards.map(card => card.id).join(',')}`;
      html = `<div class="played-row">${info.cards.map(c => cardHTML(c, 'card-played')).join('')}</div>`;
    } else if (passSeat !== undefined) {
      signature = `pass:${passSeat}`;
      html = '<div class="pass-bubble">不出</div>';
    }

    if (renderedPlayZoneSignatures.get(pos) !== signature) {
      zone.innerHTML = html;
      renderedPlayZoneSignatures.set(pos, signature);
    }
  });
}

function updateTurnTimer(): void {
  const seconds = turnDeadlineAt === null ? null : Math.max(0, Math.ceil((turnDeadlineAt - Date.now()) / 1000));
  (['bottom', 'left', 'top', 'right'] as TablePosition[]).forEach(pos => {
    const timer = document.getElementById(`timer-${pos}`);
    const active = seconds !== null && currentTurnSeat >= 0 && getTablePosition(currentTurnSeat) === pos;
    if (!timer) return;
    timer.className = `turn-timer${active ? ' visible' : ''}${active && seconds !== null && seconds <= 10 ? ' urgent' : ''}`;
    timer.textContent = active && seconds !== null ? String(seconds) : '';
  });
}

function setTurnDeadline(deadlineAt?: number): void {
  turnDeadlineAt = deadlineAt ?? null;
  if (turnTimerId !== null) window.clearInterval(turnTimerId);
  turnTimerId = turnDeadlineAt === null ? null : window.setInterval(updateTurnTimer, 250);
  updateTurnTimer();
}

// ===== 渲染对手信息 =====
function renderOpponents() {
  for (const seat of seats) {
    if (seat.seatIndex === mySeatIndex) continue;
    const pos = getTablePosition(seat.seatIndex);
    if (pos === 'bottom') continue;

    const box = document.getElementById(`box-${pos}`);
    const nameEl = document.getElementById(`name-${pos}`);
    const avatarWrap = document.getElementById(`av-${pos}`);
    const oppEl = document.getElementById(`opp-${pos}`);

    if (!box) continue;

    const isActive = currentTurnSeat === seat.seatIndex && !seat.isEliminated;
    box.className = `player-box${seat.isEliminated ? ' eliminated' : ''}${isActive ? ' active' : ''}`;

    if (nameEl) nameEl.textContent = seat.name;
    renderFaction(seat, pos);

    if (avatarWrap) {
      avatarWrap.className = `avatar-wrap${seat.isAI ? ' ai' : ' human'}`;
    }

    // 剩余牌数仅标注在牌背图标上，杜绝信息重复
    if (oppEl) {
      if (seat.isEliminated) {
        oppEl.innerHTML = `<div class="opp-card-top"><span class="cnt-badge">完</span></div>`;
      } else if (seat.handCount > 0) {
        oppEl.innerHTML = `<div class="opp-card-top"><span class="cnt-badge">${seat.handCount}</span></div>`;
      } else {
        oppEl.innerHTML = '';
      }
    }
  }
}

// ===== 渲染我的信息 =====
function renderMyInfo() {
  const badge = document.getElementById('myBadge');
  const countEl = document.getElementById('myCardCount');
  const profile = document.getElementById('myProfile');
  const nameEl = document.getElementById('name-bottom');
  const mySeat = seats.find(seat => seat.seatIndex === mySeatIndex);
  if (badge && countEl) {
    countEl.textContent = String(myHand.length);
    badge.classList.add('visible');
  }
  if (nameEl && mySeat) nameEl.textContent = mySeat.name;
  if (mySeat) renderFaction(mySeat, 'bottom');
  if (profile) {
    profile.classList.toggle('active', currentTurnSeat === mySeatIndex && !mySeat?.isEliminated);
  }
}

// ===== 渲染按钮 =====
function renderButtons() {
  const play = document.getElementById('btnPlay') as HTMLButtonElement;
  const pass = document.getElementById('btnPass') as HTMLButtonElement;
  if (!play || !pass) return;

  if (isWaitingForAction && currentTurnSeat === mySeatIndex) {
    play.classList.remove('hidden');
    play.disabled = selectedCards.length === 0;
    if (canPassNow) pass.classList.remove('hidden'); else pass.classList.add('hidden');
    pass.disabled = !canPassNow;
  } else {
    play.classList.add('hidden');
    pass.classList.add('hidden');
  }
}

function setText(t: string) {
  const el = document.getElementById('actionText');
  if (el) el.textContent = t;
}

function hideAllBtns() {
  ['btnLiberate','btnNoLiberate','btnBomb3','btnNoBomb3','btnFollow','btnNoFollow']
    .forEach(id => document.getElementById(id)?.classList.add('hidden'));
}
function showBtns(ids: string[]) {
  hideAllBtns();
  ids.forEach(id => document.getElementById(id)?.classList.remove('hidden'));
}

function renderAll() {
  renderOpponents();
  renderMyHand();
  renderMyInfo();
  renderCenter();
  renderButtons();
  updateTurnTimer();
}

// ===== 消息处理 =====
function onServerMessage(msg: any) {
  switch (msg.type) {

    case 'SERVER_GAME_START':
      mySeatIndex = msg.seatIndex;
      myHand = [...msg.hand];
      seats = msg.seats.map((s: any) => ({ ...s }));
      lastPlaysBySeat.clear();
      passedSeats.clear();
      factionHintsBySeat.clear();
      renderedPlayZoneSignatures.clear();
      setTurnDeadline();
      addLog(`游戏开始！你是 座位${mySeatIndex + 1}`);
      addLog(`手牌 ${myHand.length}张：${myHand.map(cardToString).join(' ')}`);
      renderOpponents();
      renderMyInfo();
      renderMyHand(true);
      break;

    case 'SERVER_LIBERATION_PROMPT':
      if (msg.hasChoice) {
        addLog('你可以 解放红5（移除全场所有5）');
        showBtns(['btnLiberate','btnNoLiberate']);
        setText('是否解放红5？');
        isWaitingForAction = true;
        renderButtons();
      }
      break;

    case 'SERVER_LIBERATED':
      seats = msg.seats.map((s: any) => ({ ...s }));
      myHand = myHand.filter(c => c.rank !== Rank.Five);
      addLog(`红5解放！移除了 ${msg.removedCards.length} 张5`);
      renderAll();
      break;

    case 'SERVER_YOUR_TURN':
      canPassNow = msg.canPass;
      if (!msg.lastPlay) {
        lastPlaysBySeat.clear();
        passedSeats.clear();
      }
      isWaitingForAction = true;
      currentTurnSeat = mySeatIndex;
      setTurnDeadline(msg.deadlineAt);
      if (msg.mustInclude) {
        addLog(`你出牌（必须含 ${cardToString(msg.mustInclude)}）`);
      } else if (msg.canPass) {
        addLog('轮到你（可过牌）');
      } else {
        addLog('轮到你 自由出牌');
      }
      if (msg.lastPlay) {
        lastPlaysBySeat.set(msg.lastPlay.seatIndex, { cards: msg.lastPlay.cards, pattern: msg.lastPlay.pattern });
      }
      renderAll();
      break;

    case 'SERVER_TURN_CHANGED':
      currentTurnSeat = msg.seatIndex;
      setTurnDeadline(msg.deadlineAt);
      renderAll();
      break;

    case 'SERVER_TRICK_RESET':
      lastPlaysBySeat.clear();
      passedSeats.clear();
      currentTurnSeat = msg.leaderSeatIndex;
      setTurnDeadline();
      renderAll();
      break;

    case 'SERVER_PLAYER_PLAYED': {
      const isMe = msg.seatIndex === mySeatIndex;
      if (!isMe) {
        addLog(`座位${msg.seatIndex + 1} 出了 ${msg.cards.map(cardToString).join(' ')}（剩${msg.handCount}张）`);
      } else {
        const ids = new Set(msg.cards.map((c: Card) => c.id));
        myHand = myHand.filter(c => !ids.has(c.id));
        selectedCards = [];
      }
      const si = seats.findIndex(s => s.seatIndex === msg.seatIndex);
      if (si >= 0) seats[si].handCount = msg.handCount;
      lastPlaysBySeat.set(msg.seatIndex, { cards: msg.cards, pattern: msg.pattern });
      passedSeats.delete(msg.seatIndex);
      currentTurnSeat = -1;
      setTurnDeadline();
      renderAll();
      break;
    }

    case 'SERVER_PLAYER_PASSED': {
      const pn = msg.seatIndex === mySeatIndex ? '你' : `座位${msg.seatIndex + 1}`;
      addLog(`${pn} 过牌`);
      // 同一座位的最新动作是“不出”时，应覆盖此前留在桌面的牌。
      lastPlaysBySeat.delete(msg.seatIndex);
      passedSeats.add(msg.seatIndex);
      currentTurnSeat = -1;
      setTurnDeadline();
      renderAll();
      break;
    }

    case 'SERVER_PLAY_ERROR':
      addLog(`<span style="color:#f56565">${msg.message}</span>`);
      break;

    case 'SERVER_BOMB3_TRIGGERED':
      addLog(`爆3！座位${msg.seatIndex + 1} 红桃3 → 万能牌！`);
      setText('爆3！红桃3变万能！');
      renderAll();
      break;

    case 'SERVER_FOLLOW_BOMB3_WAITING':
      setText('等待另一张红3选择是否跟报…');
      break;

    case 'SERVER_BOMB3_DECISION':
      if (msg.needDecision) {
        addLog('是否爆3？');
        showBtns(['btnBomb3','btnNoBomb3']);
        setText('是否爆3？');
        isWaitingForAction = true;
        renderButtons();
      }
      break;

    case 'SERVER_FOLLOW_BOMB3_DECISION':
      if (msg.needDecision) {
        addLog('红桃3已爆3，是否跟报？');
        showBtns(['btnFollow','btnNoFollow']);
        setText('是否跟报？');
        isWaitingForAction = true;
        renderButtons();
      }
      break;

    case 'SERVER_FOLLOW_BOMB3_RESULT':
      addLog(msg.followed
        ? `座位${msg.seatIndex + 1} 跟报！红方身份公开`
        : `座位${msg.seatIndex + 1} 不跟报`);
      break;

    case 'SERVER_FOLLOW_BOMB3_SETTLED':
      setText('');
      break;

    case 'SERVER_IDENTITY_HINT':
      addLog(`座位${msg.hint.seatIndex + 1} ${msg.hint.reason}`);
      factionHintsBySeat.set(msg.hint.seatIndex, msg.hint.inferredFaction);
      renderAll();
      break;

    case 'SERVER_FACTION_REVEALED':
      seats = msg.seats.map((s: any) => ({ ...s }));
      factionHintsBySeat.clear();
      renderAll();
      break;

    case 'SERVER_PLAYER_FINISHED': {
      const fn = msg.seatIndex === mySeatIndex ? '你' : `座位${msg.seatIndex + 1}`;
      addLog(`${fn} 出完牌！第 ${msg.rank} 名`);
      const fi = seats.findIndex(s => s.seatIndex === msg.seatIndex);
      if (fi >= 0) { seats[fi].isEliminated = true; seats[fi].finishRank = msg.rank; seats[fi].handCount = 0; }
      renderAll();
      break;
    }

    case 'SERVER_ROUND_END': {
      seats = msg.seats.map((s: any) => ({ ...s }));
      isWaitingForAction = false; currentTurnSeat = -1;
      setTurnDeadline();
      const w = msg.result.winner;
      const txt = w === 'draw' ? '平局' : w === 'redSolo' ? '独红胜利' : w === 'redTeam' ? '红方胜利' : '黑方胜利';
      addLog(`=== ${txt} ===`);
      addLog(`排名：${msg.result.rankings.map((s: number) => `座位${s+1}`).join(' > ')}`);
      document.getElementById('resultTitle')!.textContent = txt;
      document.getElementById('resultDetail')!.textContent =
        `排名：${msg.result.rankings.map((s: number) => `座位${s+1}`).join(' > ')}`;
      document.getElementById('resultModal')!.classList.remove('hidden');
      renderAll();
      break;
    }

    case 'SERVER_TRIBUTE_PHASE':
      if (msg.antiTribute) addLog('抗供！所有输家免供！');
      break;
  }
}

// ===== 全局交互 =====

(window as any).startGame = async () => {
  const ss = document.getElementById('startScreen');
  if (ss) ss.classList.add('hidden');

  transport = new LocalTransport();
  dispatcher = new ActionDispatcher();
  transport.onServerMessage(onServerMessage);
  dispatcher.setOnActionNeeded((request: ActionRequest) => {
    handleActionRequest(request);
  });

  room = new Room('LOCAL', transport, {
    playerCount: TOTAL_PLAYERS, humanCount: 1, aiDifficulty: 'normal',
  }, dispatcher);

  addLog('初始化中...');

  try {
    await room.startGame();
  } catch (e: any) {
    addLog(`错误：${e.message}`);
    console.error(e);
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
      setText('请选牌出牌');
      renderAll();
      break;
    }
    case ActionType.LiberateDecision:
      showBtns(['btnLiberate','btnNoLiberate']);
      setText('是否解放红5？');
      break;
    case ActionType.Bomb3Decision:
      showBtns(['btnBomb3','btnNoBomb3']);
      setText('是否爆3？');
      break;
    case ActionType.FollowBomb3:
      showBtns(['btnFollow','btnNoFollow']);
      setText('是否跟报？');
      break;
  }
}

(window as any).cardClick = (cardId: number) => {
  if (!isWaitingForAction) return;
  const card = myHand.find(c => c.id === cardId);
  if (!card) return;
  const idx = selectedCards.findIndex(c => c.id === cardId);
  if (idx >= 0) selectedCards.splice(idx, 1); else selectedCards.push(card);
  renderMyHand();
  renderButtons();
};

(window as any).playCards = () => {
  if (!dispatcher.hasPendingAction() || selectedCards.length === 0) {
    if (selectedCards.length === 0) addLog('请先选牌');
    return;
  }
  const ids = selectedCards.map(c => c.id);
  animatePlayCards(ids, () => {
    hideAllBtns();
    isWaitingForAction = false;
    setText('等待...');
    renderButtons();
    dispatcher.submitAction({ type: ActionType.PlayCards, cards: [...selectedCards] });
    selectedCards = [];
  });
};

(window as any).passCards = () => {
  if (!dispatcher.hasPendingAction() || !canPassNow) return;
  hideAllBtns(); isWaitingForAction = false; setText('等待...');
  renderButtons(); renderAll();
  dispatcher.submitAction({ type: ActionType.Pass });
  selectedCards = [];
};

(window as any).chooseLiberate = (liberate: boolean) => {
  if (!dispatcher.hasPendingAction()) return;
  hideAllBtns(); isWaitingForAction = false; setText('等待...');
  renderButtons();
  dispatcher.submitAction({ type: ActionType.LiberateDecision, liberate });
};

(window as any).chooseBomb3 = (bomb3: boolean) => {
  if (!dispatcher.hasPendingAction()) return;
  hideAllBtns(); isWaitingForAction = false; setText('等待...');
  renderButtons();
  dispatcher.submitAction({ type: ActionType.Bomb3Decision, bomb3 });
};

(window as any).chooseFollow = (follow: boolean) => {
  if (!dispatcher.hasPendingAction()) return;
  hideAllBtns(); isWaitingForAction = false; setText('等待...');
  renderButtons();
  dispatcher.submitAction({ type: ActionType.FollowBomb3, follow });
};

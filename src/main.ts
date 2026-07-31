/**
 * 捉红三 - 应用入口（含发牌动画 & 出牌动画）
 */

import { LocalTransport } from './server/transport/local-transport';
import { Room } from './server/room/room';
import { ActionDispatcher } from './server/room/human-seat';
import type { ActionRequest } from './server/room/seat';
import type { Card, SeatInfo, PatternResult, GameState, PlayerAction } from './shared/types';
import { ActionType, Suit, Rank, Faction, GamePhase, CardPattern } from './shared/types';
import { cardToString } from './shared/card';
import { validatePlay } from './server/game/rules-play';
import { findValidPlays } from './shared/card-type';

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
let liberated = false;
let hasPlayedBefore = false;
let heart3IsWild = false;
let turnDeadlineAt: number | null = null;
let turnTimerId: number | null = null;
const renderedPlayZoneSignatures = new Map<TablePosition, string>();
let optimisticHandBeforePlay: Card[] | null = null;
let activeLocalPlayAnimationToken: number | null = null;
let localPlayAnimationSeq = 0;
let followBomb3WaitingForLog = false;
let followBomb3ResultLogged = false;
let autoPlayEnabled = false;
let autoActionTimer: number | null = null;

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
function isRed3(c: Card): boolean {
  return c.rank === Rank.Three && (c.suit === Suit.Heart || c.suit === Suit.Diamond);
}
function hasRed3(hand: Card[]): boolean {
  return hand.some(isRed3);
}
function playFailureText(reason: string, cards?: Card[] | null): string {
  const played = cards && cards.length > 0 ? `你出的牌：${cards.map(cardToString).join(' ')}；` : '';
  return `<span style="color:#f56565">出牌失败：${played}${reason}</span>`;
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
function isBombPattern(pattern?: PatternResult | null): boolean {
  return !!pattern?.isBomb;
}
function bombText(pattern?: PatternResult | null): string {
  if (!isBombPattern(pattern)) return '';
  if (pattern?.pattern === CardPattern.Rocket) return '王炸';
  if (pattern?.pattern === CardPattern.SuperBomb) return '超级炸弹';
  if ((pattern?.bombLevel ?? 0) <= 1) return '小炸弹';
  return '炸弹';
}
function playedCardsHTML(cards: Card[], pattern?: PatternResult | null): string {
  const bomb = isBombPattern(pattern);
  const label = bomb ? `<div class="bomb-label">${bombText(pattern)}</div>` : '';
  return `<div class="played-row${bomb ? ' bomb-play' : ''}">${cards.map(c => cardHTML(c, 'card-played')).join('')}${label}</div>`;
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
    // 手牌保持横平竖直，不做倾斜/扇形旋转。
    const dealStyle = dealing
      ? `--dx:${(Math.random()-0.5)*120}px;--rot:0deg;--settle-rot:0deg;animation-delay:${i*55}ms;`
      : `--settle-rot:0deg;`;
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
type FlyingCardSnapshot = { card: Card; rect: DOMRect };

function captureFlyingCards(cards: Card[]): FlyingCardSnapshot[] {
  return cards.flatMap(card => {
    const src = document.querySelector<HTMLElement>(`#myHand [data-id="${card.id}"]`);
    return src ? [{ card, rect: src.getBoundingClientRect() }] : [];
  });
}

function measurePlayedTargets(cards: Card[]): DOMRect[] {
  const zone = document.getElementById('played-bottom');
  if (!zone) return [];

  const previousHTML = zone.innerHTML;
  zone.innerHTML = `<div class="played-row play-target-measure" style="visibility:hidden">${cards.map(c => cardHTML(c, 'card-played')).join('')}</div>`;
  const targets = Array.from(zone.querySelectorAll<HTMLElement>('.card-played')).map(el => el.getBoundingClientRect());
  zone.innerHTML = previousHTML;
  return targets;
}

function animatePlayCards(flyingCards: FlyingCardSnapshot[], cardsToPlay: Card[], onDone: () => void) {
  if (flyingCards.length === 0) { onDone(); return; }

  const targetRects = measurePlayedTargets(cardsToPlay);
  const zoneRect = document.getElementById('played-bottom')?.getBoundingClientRect();
  const fallbackTarget = zoneRect
    ? { left: zoneRect.left + zoneRect.width / 2 - 20, top: zoneRect.top + zoneRect.height / 2 - 28, width: 40, height: 56 }
    : null;

  const animations: Animation[] = [];
  const clones: HTMLElement[] = [];

  flyingCards.forEach(({ card, rect }, index) => {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = cardHTML(card);
    const clone = wrapper.firstElementChild as HTMLElement | null;
    if (!clone) return;

    const target = targetRects[index] ?? fallbackTarget;
    if (!target) return;

    clone.style.cssText = `
      position:fixed;
      left:${rect.left}px;top:${rect.top}px;
      width:${rect.width}px;height:${rect.height}px;
      pointer-events:none;
      z-index:90;
      transform-origin:center center;
      will-change:transform,opacity;
      backface-visibility:hidden;
    `;
    clone.className = `${clone.className} flying-card`;
    document.body.appendChild(clone);
    clones.push(clone);

    const scaleX = target.width / rect.width;
    const scaleY = target.height / rect.height;
    const dx = target.left + target.width / 2 - (rect.left + rect.width / 2);
    const dy = target.top + target.height / 2 - (rect.top + rect.height / 2);
    const lift = Math.min(80, Math.max(34, Math.abs(dy) * 0.16));

    const animation = clone.animate([
      { transform: 'translate3d(0,0,0) scale(1)', opacity: 1, offset: 0 },
      { transform: `translate3d(${dx * 0.34}px,${dy * 0.34 - lift}px,0) scale(${1.04}) rotate(${index % 2 ? 2 : -2}deg)`, opacity: 1, offset: 0.46 },
      { transform: `translate3d(${dx}px,${dy}px,0) scale(${scaleX},${scaleY}) rotate(0deg)`, opacity: 1, offset: 0.86 },
      { transform: `translate3d(${dx}px,${dy}px,0) scale(${scaleX},${scaleY}) rotate(0deg)`, opacity: 1, offset: 1 },
    ], {
      duration: 560,
      delay: index * 26,
      easing: 'cubic-bezier(.16,1,.3,1)',
      fill: 'forwards',
    });
    animations.push(animation);
  });

  Promise.all(animations.map(animation => animation.finished.catch(() => undefined))).then(() => {
    // 先把真实桌面牌渲染到飞行牌下方，再移除克隆牌，避免“消失一下再出现”的卡顿感。
    onDone();
    requestAnimationFrame(() => clones.forEach(c => c.remove()));
  });
}

// AI出牌动画（从对应方向弹入）
function animateAIPlay(pos: string, onDone: () => void) {
  setTimeout(onDone, 200);
}

function triggerBombAnimation(seatIndex: number, pattern?: PatternResult | null): void {
  if (!isBombPattern(pattern)) return;
  const pos = getTablePosition(seatIndex);
  const zone = document.getElementById(`played-${pos}`);
  const rect = zone?.getBoundingClientRect();
  if (!rect) return;

  const table = document.getElementById('table');
  table?.classList.remove('bomb-shake');
  // 触发重排，确保连续炸弹也能重新播放震动动画。
  void table?.offsetWidth;
  table?.classList.add('bomb-shake');
  window.setTimeout(() => table?.classList.remove('bomb-shake'), 560);

  const row = zone?.querySelector<HTMLElement>('.played-row');
  row?.classList.remove('bomb-hit');
  void row?.offsetWidth;
  row?.classList.add('bomb-hit');

  const burst = document.createElement('div');
  burst.className = 'bomb-burst';
  burst.style.left = `${rect.left + rect.width / 2}px`;
  burst.style.top = `${rect.top + rect.height / 2}px`;
  burst.innerHTML = `
    <div class="bomb-ring"></div>
    <div class="bomb-flash">${bombText(pattern)}</div>
    <span style="--a:-72deg"></span><span style="--a:-34deg"></span><span style="--a:0deg"></span>
    <span style="--a:38deg"></span><span style="--a:78deg"></span><span style="--a:124deg"></span>`;
  document.body.appendChild(burst);
  window.setTimeout(() => burst.remove(), 920);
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
  const seconds = turnDeadlineAt === null ? null : Math.max(0, Math.ceil((turnDeadlineAt - Date.now()) / 1000));
  (['bottom', 'left', 'top', 'right'] as TablePosition[]).forEach(pos => {
    const zone = document.getElementById(`played-${pos}`);
    if (!zone) return;

    const isActiveTurn = seconds !== null && currentTurnSeat >= 0 && getTablePosition(currentTurnSeat) === pos;
    const play = [...lastPlaysBySeat.entries()].find(([seatIndex]) => getTablePosition(seatIndex) === pos);
    const passSeat = [...passedSeats].find(seatIndex => getTablePosition(seatIndex) === pos);
    let signature = 'empty';
    let html = '';

    if (isActiveTurn) {
      // 轮到该玩家时，倒计时闹钟占用该玩家的出牌区，临时替换桌面上的牌/不出提示。
      signature = `timer:${currentTurnSeat}`;
      html = `<div class="turn-timer table-turn-timer visible${seconds <= 10 ? ' urgent' : ''}" id="table-timer-${pos}" aria-label="回合倒计时">${seconds}</div>`;
    } else if (play) {
      const [seatIndex, info] = play;
      signature = `cards:${seatIndex}:${info.cards.map(card => card.id).join(',')}`;
      html = playedCardsHTML(info.cards, info.pattern);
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
    // 旧位置的头像/按钮旁倒计时不再显示；倒计时统一放进出牌区。
    const legacyTimer = document.getElementById(`timer-${pos}`);
    if (legacyTimer) {
      legacyTimer.className = 'turn-timer';
      legacyTimer.textContent = '';
    }

    const active = seconds !== null && currentTurnSeat >= 0 && getTablePosition(currentTurnSeat) === pos;
    const tableTimer = document.getElementById(`table-timer-${pos}`);
    if (!tableTimer) return;
    tableTimer.className = `turn-timer table-turn-timer${active ? ' visible' : ''}${active && seconds !== null && seconds <= 10 ? ' urgent' : ''}`;
    tableTimer.textContent = active && seconds !== null ? String(seconds) : '';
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

function createLocalValidationState(overrides: Partial<GameState> = {}): GameState {
  const playerCount = seats.length || TOTAL_PLAYERS;
  const hands = Array.from({ length: playerCount }, (_, seatIndex) =>
    seatIndex === mySeatIndex ? [...myHand] : []
  );

  return {
    phase: hasPlayedBefore ? GamePhase.Playing : GamePhase.FirstPlay,
    playerCount,
    currentSeatIndex: currentTurnSeat,
    lastPlay: (dispatcher.getCurrentRequest()?.params?.lastPlay as GameState['lastPlay'] | undefined) ?? null,
    passCount: passedSeats.size,
    hands,
    factions: Array.from({ length: playerCount }, (_, seatIndex) =>
      seats.find(seat => seat.seatIndex === seatIndex)?.faction ?? Faction.Unknown
    ),
    liberated,
    hasPlayedBefore,
    bomb3Used: heart3IsWild,
    heart3IsWild,
    followBomb3Seat: -1,
    playHistory: [],
    rankings: [],
    identityHints: [],
    ...overrides,
  };
}

function renderAutoPlayToggle(): void {
  const btn = document.getElementById('autoPlayBtn') as HTMLButtonElement | null;
  if (!btn) return;
  btn.classList.toggle('active', autoPlayEnabled);
  btn.setAttribute('aria-pressed', String(autoPlayEnabled));
  btn.textContent = autoPlayEnabled ? '托管中' : '托管';
  btn.title = autoPlayEnabled ? '点击取消托管' : '点击开启托管';
}

function clearAutoActionTimer(): void {
  if (autoActionTimer !== null) {
    window.clearTimeout(autoActionTimer);
    autoActionTimer = null;
  }
}

function countRank(hand: Card[], rank: Rank): number {
  return hand.filter(card => card.rank === rank).length;
}

type AutoPlayable = { play: Card[]; result: PatternResult };

function chooseAutoPlay(request: ActionRequest): PlayerAction {
  const hand = [...(request.hand ?? myHand)];
  const params = request.params ?? {};
  const canPassRequest = (params.canPass as boolean | undefined) ?? canPassNow;
  const lastPlay = (params.lastPlay as GameState['lastPlay'] | undefined) ?? null;
  const mustInclude = (params.mustInclude as Card | null | undefined) ?? null;
  const wild = (params.heart3IsWild as boolean | undefined) ?? heart3IsWild;
  const playerCount = seats.length || TOTAL_PLAYERS;
  const hands = Array.from({ length: playerCount }, (_, seatIndex) =>
    seatIndex === mySeatIndex ? [...hand] : []
  );
  const validationState = createLocalValidationState({
    hands,
    lastPlay,
    heart3IsWild: wild,
    bomb3Used: wild,
    currentSeatIndex: mySeatIndex,
  });

  const validPlays: AutoPlayable[] = findValidPlays(hand, lastPlay?.pattern ?? null, wild)
    .filter(play => !mustInclude || play.some(card => card.id === mustInclude.id))
    .flatMap(play => {
      const validation = validatePlay(validationState, mySeatIndex, play);
      return validation.valid ? [{ play, result: validation.pattern }] : [];
    });

  if (validPlays.length === 0) {
    if (canPassRequest) return { type: ActionType.Pass };
    const fallback = mustInclude && hand.some(card => card.id === mustInclude.id) ? [mustInclude] : hand.slice(-1);
    return fallback.length > 0 ? { type: ActionType.PlayCards, cards: fallback } : { type: ActionType.Pass };
  }

  validPlays.sort((a, b) => {
    const aBomb = isBombPattern(a.result);
    const bBomb = isBombPattern(b.result);
    if (aBomb !== bBomb) return aBomb ? 1 : -1;
    if (a.play.length !== b.play.length) return a.play.length - b.play.length;
    if (a.result.mainRank !== b.result.mainRank) return a.result.mainRank - b.result.mainRank;
    return a.play.reduce((sum, card) => sum + card.rank, 0) - b.play.reduce((sum, card) => sum + card.rank, 0);
  });

  const best = validPlays[0];
  // 能过牌时尽量不为了压普通牌浪费炸弹。
  if (canPassRequest && lastPlay && !isBombPattern(lastPlay.pattern) && isBombPattern(best.result)) {
    return { type: ActionType.Pass };
  }

  return { type: ActionType.PlayCards, cards: best.play };
}

function chooseAutoAction(request: ActionRequest): PlayerAction {
  const hand = request.hand ?? myHand;
  switch (request.type) {
    case ActionType.PlayCards:
      return chooseAutoPlay(request);
    case ActionType.LiberateDecision:
      return { type: ActionType.LiberateDecision, liberate: countRank(hand, Rank.Five) <= 1 };
    case ActionType.Bomb3Decision:
      return { type: ActionType.Bomb3Decision, bomb3: countRank(hand, Rank.Four) >= 2 || hand.length <= 6 };
    case ActionType.FollowBomb3:
      return { type: ActionType.FollowBomb3, follow: countRank(hand, Rank.Four) >= 2 || hand.length <= 6 };
    default:
      return { type: ActionType.Pass };
  }
}

function autoActionText(action: PlayerAction): string {
  switch (action.type) {
    case ActionType.PlayCards:
      return `托管出牌：${action.cards.map(cardToString).join(' ')}`;
    case ActionType.Pass:
      return '托管过牌';
    case ActionType.LiberateDecision:
      return `托管选择：${action.liberate ? '解放红5' : '不解放红5'}`;
    case ActionType.Bomb3Decision:
      return `托管选择：${action.bomb3 ? '爆3' : '不爆3'}`;
    case ActionType.FollowBomb3:
      return `托管选择：${action.follow ? '跟报' : '不跟报'}`;
    default:
      return '托管操作';
  }
}

function submitAutoAction(action: PlayerAction): void {
  if (!dispatcher?.hasPendingAction()) return;
  addLog(`<span style="color:#facc15">${autoActionText(action)}</span>`);

  if (action.type === ActionType.PlayCards) {
    if (action.cards.length === 0) return;
    selectedCards = [...action.cards];
    renderMyHand();
    renderButtons();
    window.setTimeout(() => {
      if (autoPlayEnabled && dispatcher?.hasPendingAction()) {
        (window as any).playCards();
      }
    }, 160);
    return;
  }

  if (action.type === ActionType.Pass) {
    (window as any).passCards();
    return;
  }

  hideAllBtns();
  isWaitingForAction = false;
  setText('托管中...');
  renderButtons();
  dispatcher.submitAction(action);
}

function scheduleAutoAction(request: ActionRequest): void {
  clearAutoActionTimer();
  if (!autoPlayEnabled) return;

  autoActionTimer = window.setTimeout(() => {
    autoActionTimer = null;
    if (!autoPlayEnabled || !dispatcher?.hasPendingAction()) return;
    submitAutoAction(chooseAutoAction(request));
  }, 520);
}

function renderAll() {
  renderOpponents();
  renderMyHand();
  renderMyInfo();
  renderCenter();
  renderButtons();
  renderAutoPlayToggle();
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
      liberated = false;
      hasPlayedBefore = false;
      heart3IsWild = false;
      followBomb3WaitingForLog = false;
      followBomb3ResultLogged = false;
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
      liberated = true;
      myHand = myHand.filter(c => c.rank !== Rank.Five);
      addLog(`红5解放！移除了 ${msg.removedCards.length} 张5`);
      renderAll();
      break;

    case 'SERVER_LIBERATION_DECLINED':
      liberated = false;
      addLog(msg.seatIndex === mySeatIndex
        ? '你选择不解放红5，红桃5保留，首轮必须带红桃5'
        : `座位${msg.seatIndex + 1} 选择不解放红5，红桃5保留`);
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
      const isLocalPlayAnimating = isMe && activeLocalPlayAnimationToken !== null;
      if (!isMe) {
        addLog(`座位${msg.seatIndex + 1} 出了 ${msg.cards.map(cardToString).join(' ')}（剩${msg.handCount}张）`);
      } else {
        optimisticHandBeforePlay = null;
        if (!isLocalPlayAnimating) {
          const ids = new Set(msg.cards.map((c: Card) => c.id));
          myHand = myHand.filter(c => !ids.has(c.id));
        }
        selectedCards = [];
      }
      hasPlayedBefore = true;
      const si = seats.findIndex(s => s.seatIndex === msg.seatIndex);
      if (si >= 0) seats[si].handCount = msg.handCount;

      // 本地出牌动画还在飞行时，先不要把桌面牌提前渲染出来；
      // 等飞行牌到桌面后再落成真实牌，避免一边飞一边桌上已出现同一手牌。
      if (isLocalPlayAnimating) {
        currentTurnSeat = -1;
        setTurnDeadline();
        renderOpponents();
        renderMyInfo();
        renderButtons();
        break;
      }

      lastPlaysBySeat.set(msg.seatIndex, { cards: msg.cards, pattern: msg.pattern });
      passedSeats.delete(msg.seatIndex);
      currentTurnSeat = -1;
      setTurnDeadline();
      renderAll();
      triggerBombAnimation(msg.seatIndex, msg.pattern);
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
      addLog(playFailureText(msg.message, msg.cards));
      if (optimisticHandBeforePlay) {
        myHand = optimisticHandBeforePlay;
        optimisticHandBeforePlay = null;
        activeLocalPlayAnimationToken = null;
        selectedCards = [];
        renderedPlayZoneSignatures.delete('bottom');
        renderAll();
      }
      break;

    case 'SERVER_BOMB3_TRIGGERED': {
      heart3IsWild = true;
      // 爆3者必定持有红桃3，身份可立即推理为红方。
      factionHintsBySeat.set(msg.seatIndex, Faction.RedTeam);
      addLog(`爆3！座位${msg.seatIndex + 1} 红桃3 → 万能牌！`);
      addLog(`身份标记：座位${msg.seatIndex + 1} 爆3，标为红方`);
      // 如果本地玩家手里没有任何红3，看到别人爆3后也能确认自己是黑方。
      if (msg.seatIndex !== mySeatIndex && !hasRed3(myHand)) {
        factionHintsBySeat.set(mySeatIndex, Faction.BlackTeam);
        addLog('身份标记：你没有红3，标为黑方');
      }
      setText('爆3！红桃3变万能！');
      renderAll();
      break;
    }

    case 'SERVER_FOLLOW_BOMB3_WAITING':
      followBomb3WaitingForLog = true;
      followBomb3ResultLogged = false;
      addLog('等待其他红3玩家选择是否跟报…');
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
      followBomb3ResultLogged = true;
      addLog(msg.followed
        ? `跟报结果：座位${msg.seatIndex + 1} 跟报！红方身份公开`
        : `跟报结果：座位${msg.seatIndex + 1} 不跟报`);
      break;

    case 'SERVER_FOLLOW_BOMB3_SETTLED':
      if (followBomb3WaitingForLog && !followBomb3ResultLogged) {
        addLog('跟报结果：没有其他玩家跟报');
      }
      followBomb3WaitingForLog = false;
      followBomb3ResultLogged = false;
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
  renderAutoPlayToggle();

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

  scheduleAutoAction(request);
}

(window as any).toggleAutoPlay = () => {
  autoPlayEnabled = !autoPlayEnabled;
  renderAutoPlayToggle();
  clearAutoActionTimer();
  addLog(`<span style="color:#facc15">托管已${autoPlayEnabled ? '开启' : '关闭'}</span>`);

  if (autoPlayEnabled && dispatcher?.hasPendingAction()) {
    const request = dispatcher.getCurrentRequest();
    if (request) scheduleAutoAction(request);
  }
};

(window as any).cardClick = (cardId: number) => {
  if (!isWaitingForAction || autoPlayEnabled) return;
  const card = myHand.find(c => c.id === cardId);
  if (!card) return;
  const idx = selectedCards.findIndex(c => c.id === cardId);
  if (idx >= 0) selectedCards.splice(idx, 1); else selectedCards.push(card);
  renderMyHand();
  renderButtons();
};

(window as any).playCards = () => {
  if (!autoPlayEnabled) clearAutoActionTimer();
  if (!dispatcher.hasPendingAction() || selectedCards.length === 0) {
    if (selectedCards.length === 0) addLog('请先选牌');
    return;
  }
  const validation = validatePlay(createLocalValidationState(), mySeatIndex, selectedCards);
  if (!validation.valid) {
    addLog(playFailureText(validation.reason ?? '非法出牌', selectedCards));
    return;
  }

  const cardsToPlay = [...selectedCards];
  const ids = new Set(cardsToPlay.map(c => c.id));
  const flyingCards = captureFlyingCards(cardsToPlay);
  const animationToken = ++localPlayAnimationSeq;

  // 先从手牌区扣掉已出的牌，让剩余手牌立即补位；飞行动画使用扣牌前捕获的位置继续飞向牌桌。
  optimisticHandBeforePlay = [...myHand];
  activeLocalPlayAnimationToken = animationToken;
  myHand = myHand.filter(c => !ids.has(c.id));
  selectedCards = [];
  hideAllBtns();
  isWaitingForAction = false;
  currentTurnSeat = -1;
  setTurnDeadline();
  setText('等待...');
  renderMyHand();
  renderMyInfo();
  renderButtons();
  renderedPlayZoneSignatures.delete('bottom');
  renderCenter();

  // 立即把动作交给服务端校验，避免动画期间 UI 乐观扣牌影响后续回合/重试状态。
  dispatcher.submitAction({ type: ActionType.PlayCards, cards: cardsToPlay });

  animatePlayCards(flyingCards, cardsToPlay, () => {
    if (activeLocalPlayAnimationToken !== animationToken) return;
    activeLocalPlayAnimationToken = null;
    lastPlaysBySeat.set(mySeatIndex, { cards: cardsToPlay, pattern: validation.pattern });
    passedSeats.delete(mySeatIndex);
    renderedPlayZoneSignatures.delete('bottom');
    renderCenter();
    triggerBombAnimation(mySeatIndex, validation.pattern);
  });
};

(window as any).passCards = () => {
  if (!autoPlayEnabled) clearAutoActionTimer();
  if (!dispatcher.hasPendingAction() || !canPassNow) return;
  hideAllBtns(); isWaitingForAction = false; setText('等待...');
  renderButtons(); renderAll();
  dispatcher.submitAction({ type: ActionType.Pass });
  selectedCards = [];
};

(window as any).chooseLiberate = (liberate: boolean) => {
  if (!autoPlayEnabled) clearAutoActionTimer();
  if (!dispatcher.hasPendingAction()) return;
  hideAllBtns(); isWaitingForAction = false; setText('等待...');
  renderButtons();
  dispatcher.submitAction({ type: ActionType.LiberateDecision, liberate });
};

(window as any).chooseBomb3 = (bomb3: boolean) => {
  if (!autoPlayEnabled) clearAutoActionTimer();
  if (!dispatcher.hasPendingAction()) return;
  hideAllBtns(); isWaitingForAction = false; setText('等待...');
  renderButtons();
  dispatcher.submitAction({ type: ActionType.Bomb3Decision, bomb3 });
};

(window as any).chooseFollow = (follow: boolean) => {
  if (!autoPlayEnabled) clearAutoActionTimer();
  if (!dispatcher.hasPendingAction()) return;
  hideAllBtns(); isWaitingForAction = false; setText('等待...');
  renderButtons();
  dispatcher.submitAction({ type: ActionType.FollowBomb3, follow });
};

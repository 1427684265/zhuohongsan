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
let isInitialDealing = false;
let initialDealToken = 0;
let dealingVisibleMyHand: Card[] | null = null;
let dealingCountsBySeat: Map<number, number> | null = null;
let preserveDealtHandOnNextRender = false;
let queuedServerMessages: any[] = [];
let queuedActionRequests: ActionRequest[] = [];

const TOTAL_PLAYERS = 4;

type TablePosition = 'bottom' | 'left' | 'top' | 'right';

// V3 发牌顺序按逆时针递增：自己 → 左侧 → 顶部 → 右侧。
// 无论本地玩家的绝对 seatIndex 是多少，都固定显示在底部。
const RELATIVE_POSITIONS: TablePosition[] = ['bottom', 'left', 'top', 'right'];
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
  const visibleHand = dealingVisibleMyHand ?? myHand;
  if (countEl) countEl.textContent = String(visibleHand.length);
  if (badge) badge.classList.add('visible');

  if (preserveDealtHandOnNextRender && dealingVisibleMyHand === null) {
    preserveDealtHandOnNextRender = false;
    const expectedIds = sortHand(myHand).map(card => card.id);
    const renderedCards = Array.from(el.querySelectorAll<HTMLElement>(':scope > [data-id]'));
    const renderedIds = renderedCards.map(card => Number(card.dataset.id));
    if (renderedIds.length === expectedIds.length && renderedIds.every((id, index) => id === expectedIds[index])) {
      renderedCards.forEach((cardEl, index) => {
        cardEl.classList.toggle('selected', selectedCards.some(card => card.id === expectedIds[index]));
      });
      return;
    }
  }

  const cardW = measureHandCardSize().width;
  const compactLandscape = window.matchMedia('(orientation: landscape) and (max-height: 430px)').matches;
  // 微信/浏览器横屏会压缩可用高度，左下角个人信息需要预留一点横向空间，避免遮住第一张手牌。
  const reservedSideSpace = compactLandscape ? Math.min(132, Math.max(104, window.innerWidth * 0.13)) : 0;
  const containerW = Math.max(260, (el.parentElement?.clientWidth || window.innerWidth - 24) - reservedSideSpace);
  const n = visibleHand.length;
  // 默认错落堆叠 -24px
  let overlapMargin = -22;
  if (n > 1) {
    const totalNeeded = cardW + (n - 1) * (cardW + overlapMargin);
    if (totalNeeded > containerW) {
      overlapMargin = Math.max(-40, (containerW - cardW) / (n - 1) - cardW);
    }
  }

  // 发牌过程中保持实际拿牌顺序；三轮全部结束后才按牌力排序。
  const displayedHand = dealingVisibleMyHand === null ? sortHand(visibleHand) : [...visibleHand];

  el.innerHTML = displayedHand.map((card, i) => {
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

function delay(ms: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

function nextAnimationFrame(): Promise<void> {
  return new Promise(resolve => window.requestAnimationFrame(() => resolve()));
}

function createVisualDealOrder(hand: Card[]): Card[] {
  // 动画完全可复现：采用服务端给出的原始顺序，不再二次随机洗牌。
  return [...hand];
}

function dealBackHTML(className = ''): string {
  return `<div class="deal-card-back ${className}" aria-hidden="true">
    <div class="deal-back-pattern">捉<br>红<br>三</div>
  </div>`;
}

type InitialHandLayout = {
  cardWidth: number;
  cardHeight: number;
  startX: number;
  step: number;
};

let initialDealLayoutSnapshot: InitialHandLayout | null = null;
type PendingOwnDealReveal = {
  cardEl: HTMLElement;
  targetX: number;
  lowY: number;
  token: number;
};
let pendingOwnDealReveal: PendingOwnDealReveal | null = null;
const activeOwnDealReveals = new Set<Promise<void>>();

function measureHandCardSize(): { width: number; height: number } {
  const probe = document.createElement('div');
  probe.className = 'card hand-card-size-probe';
  probe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(probe);
  const rect = probe.getBoundingClientRect();
  probe.remove();
  return {
    width: rect.width || (window.innerHeight < 510 ? 58 : 70),
    height: rect.height || (window.innerHeight < 510 ? 85 : 102),
  };
}

function initialHandLayout(count: number): InitialHandLayout {
  const handEl = document.getElementById('myHand');
  const { width: cardWidth, height: cardHeight } = measureHandCardSize();
  const containerWidth = Math.max(cardWidth, handEl?.clientWidth || window.innerWidth * .7);
  let step = cardWidth - 22;
  if (count > 1 && cardWidth + (count - 1) * step > containerWidth) {
    step = Math.max(cardWidth - 40, (containerWidth - cardWidth) / (count - 1));
  }
  const totalWidth = count <= 0 ? 0 : cardWidth + (count - 1) * step;
  return {
    cardWidth,
    cardHeight,
    startX: Math.max(0, (containerWidth - totalWidth) / 2),
    step,
  };
}

function setupStableInitialHand(): void {
  const handEl = document.getElementById('myHand');
  if (!handEl) return;
  initialDealLayoutSnapshot = null;
  pendingOwnDealReveal = null;
  activeOwnDealReveals.clear();
  handEl.classList.add('initial-deal-hand');
  handEl.innerHTML = '';

  seats.forEach(seat => {
    if (seat.seatIndex === mySeatIndex) return;
    const pos = getTablePosition(seat.seatIndex);
    const oppEl = document.getElementById(`opp-${pos}`);
    if (oppEl) {
      oppEl.innerHTML = '<div class="opp-card-top"><span class="cnt-badge">0</span></div>';
    }
  });
  const countEl = document.getElementById('myCardCount');
  if (countEl) countEl.textContent = '0';
}

function stableBottomTargetRect(indexInHand: number, stageCountOverride?: number): DOMRect | null {
  const handEl = document.getElementById('myHand');
  if (!handEl) return null;
  const handRect = handEl.getBoundingClientRect();
  const layout = initialDealLayoutSnapshot ?? initialHandLayout(myHand.length);
  // 发牌开始前就按最终 14 张手牌的总宽度计算槽位。
  // 即使当前只发到第 5/10 张，也不重新居中或改变间距；最后一张落下时整组天然居中，
  // 且发牌阶段与排序后的整体宽度完全一致。
  void stageCountOverride;
  return new DOMRect(
    handRect.left + layout.startX + indexInHand * layout.step,
    handRect.bottom - layout.cardHeight,
    layout.cardWidth,
    layout.cardHeight,
  );
}

async function relayoutOwnDealStage(totalCount: number, token: number): Promise<void> {
  const handEl = document.getElementById('myHand');
  if (!handEl || token !== initialDealToken) return;
  const handRect = handEl.getBoundingClientRect();
  const cards = Array.from(handEl.querySelectorAll<HTMLElement>('.initial-hand-card'));
  const animations = cards.map(card => {
    const index = Number(card.dataset.dealIndex);
    const target = stableBottomTargetRect(index, totalCount);
    if (!target) return null;
    const current = currentLocalCardPosition(card, handEl);
    const targetX = target.left - handRect.left;
    const targetY = target.top - (handRect.bottom - target.height);
    card.style.transform = `translate3d(${targetX}px,${targetY}px,0)`;
    card.dataset.dealX = String(targetX);
    card.dataset.dealY = String(targetY);
    return card.animate([
      { transform: `translate3d(${current.x}px,${current.y}px,0)` },
      { transform: `translate3d(${targetX}px,${targetY}px,0)` },
    ], {
      duration: 100,
      easing: 'cubic-bezier(.22,.61,.36,1)',
    });
  }).filter((animation): animation is Animation => animation !== null);
  await Promise.all(animations.map(animation => animation.finished.catch(() => undefined)));
}

function dealTargetRect(position: TablePosition, indexInHand: number): DOMRect | null {
  if (position === 'bottom') return stableBottomTargetRect(indexInHand);
  return document.getElementById(`opp-${position}`)?.getBoundingClientRect() ?? null;
}

function updateStableOpponentCount(seatIndex: number, count: number): void {
  const pos = getTablePosition(seatIndex);
  const badge = document.querySelector<HTMLElement>(`#opp-${pos} .cnt-badge`);
  if (badge) badge.textContent = String(count);
}

function currentLocalCardPosition(cardEl: HTMLElement, handEl: HTMLElement): { x: number; y: number } {
  const cardRect = cardEl.getBoundingClientRect();
  const handRect = handEl.getBoundingClientRect();
  return {
    x: cardRect.left - handRect.left,
    y: cardRect.top - handRect.top,
  };
}

function stopCardAnimationsAtCurrentPosition(cardEl: HTMLElement, handEl: HTMLElement): { x: number; y: number } {
  const current = currentLocalCardPosition(cardEl, handEl);
  cardEl.getAnimations().forEach(animation => animation.cancel());
  cardEl.style.transform = `translate3d(${current.x}px,${current.y}px,0)`;
  cardEl.dataset.dealX = String(current.x);
  return current;
}

function createOwnFlyingDealCard(card: Card): HTMLElement | null {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = cardHTML(card, 'deal-flying-card deal-own-flying-card');
  const cardEl = wrapper.firstElementChild as HTMLElement | null;
  if (!cardEl) return null;
  cardEl.dataset.id = String(card.id);

  const back = document.createElement('div');
  back.className = 'deal-own-card-back';
  back.innerHTML = '<div class="deal-back-pattern">捉<br>红<br>三</div>';
  cardEl.appendChild(back);
  return cardEl;
}

function revealPreviousOwnDealCard(token: number): Promise<void> | null {
  const pending = pendingOwnDealReveal;
  if (!pending || pending.token !== token) return null;
  pendingOwnDealReveal = null;

  const { cardEl, targetX, lowY } = pending;
  const back = cardEl.querySelector<HTMLElement>('.deal-own-card-back');
  // 停掉牌背落地时极轻的压缩回弹，从当前低位进入同一条“翻面 + 抬升”时间轴。
  cardEl.getAnimations().forEach(animation => animation.cancel());
  cardEl.style.transformOrigin = '50% 68%';
  const reveal = cardEl.animate([
    {
      transform: `translate3d(${targetX}px,${lowY}px,0) rotateY(0deg) scaleY(1)`,
      offset: 0,
      easing: 'cubic-bezier(.48,.02,.72,.42)',
    },
    {
      // 前半程以翻面为主，只轻微起牌，避免一触发就突然向上跳。
      transform: `translate3d(${targetX}px,${lowY * .88}px,0) rotateY(88deg) scaleY(.995)`,
      offset: .48,
      easing: 'linear',
    },
    {
      // 牌呈侧边时切换到正面，再继续展开；视觉上仍是同一张牌。
      transform: `translate3d(${targetX}px,${lowY * .88}px,0) rotateY(-88deg) scaleY(.995)`,
      offset: .501,
      easing: 'cubic-bezier(.18,.72,.22,1)',
    },
    {
      transform: `translate3d(${targetX}px,${lowY * .34}px,0) rotateY(-38deg) scaleY(1)`,
      offset: .72,
      easing: 'cubic-bezier(.16,.82,.24,1)',
    },
    {
      transform: `translate3d(${targetX}px,-.7px,0) rotateY(-4deg) scaleY(1)`,
      offset: .9,
      easing: 'ease-out',
    },
    { transform: `translate3d(${targetX}px,0,0) rotateY(0deg) scaleY(1)`, offset: 1 },
  ], {
    duration: 92,
    easing: 'linear',
  });
  cardEl.style.transform = `translate3d(${targetX}px,0,0)`;

  const faceSwap = back?.animate([
    { opacity: 1, offset: 0 },
    { opacity: 1, offset: .49 },
    { opacity: 0, offset: .51 },
    { opacity: 0, offset: 1 },
  ], {
    duration: 92,
    easing: 'linear',
    fill: 'forwards',
  });

  const completed = Promise.all([
    reveal.finished.catch(() => undefined),
    faceSwap?.finished.catch(() => undefined) ?? Promise.resolve(),
  ]).then(() => {
    back?.remove();
    cardEl.classList.remove('deal-awaiting-reveal');
    cardEl.dataset.dealY = '';
    cardEl.style.transformOrigin = '';
  });
  activeOwnDealReveals.add(completed);
  void completed.finally(() => activeOwnDealReveals.delete(completed));
  return completed;
}

async function waitForOwnDealReveals(): Promise<void> {
  await Promise.all([...activeOwnDealReveals]);
}

async function landOwnDealtCard(
  cardEl: HTMLElement,
  indexInHand: number,
  targetRect: DOMRect,
  token: number,
): Promise<void> {
  const handEl = document.getElementById('myHand');
  if (!handEl) return;

  // 在同一个绘制任务里把固定定位的飞牌切换为手牌绝对定位，节点和屏幕坐标均不变。
  cardEl.getAnimations().forEach(animation => animation.cancel());
  cardEl.querySelector<HTMLElement>('.deal-own-card-back')?.remove();
  cardEl.classList.add('initial-hand-card');
  cardEl.classList.remove('deal-flying-card', 'deal-own-flying-card');
  cardEl.style.cssText = '';
  handEl.appendChild(cardEl);

  const handRect = handEl.getBoundingClientRect();
  const layout = initialDealLayoutSnapshot ?? initialHandLayout(myHand.length);
  const targetX = targetRect.left - handRect.left;
  const absoluteCardTop = handRect.bottom - targetRect.height;
  const targetY = targetRect.top - absoluteCardTop;
  cardEl.style.width = `${layout.cardWidth}px`;
  cardEl.style.height = `${layout.cardHeight}px`;
  cardEl.style.zIndex = String(indexInHand + 1);
  cardEl.dataset.dealIndex = String(indexInHand);
  cardEl.dataset.dealX = String(targetX);
  cardEl.dataset.dealY = String(targetY);
  cardEl.style.transform = `translate3d(${targetX}px,${targetY}px,0)`;
  cardEl.setAttribute('onclick', `window.cardClick(${cardEl.dataset.id})`);
  cardEl.style.opacity = '1';

  const countEl = document.getElementById('myCardCount');
  if (countEl) countEl.textContent = String(indexInHand + 1);
}

function flyInitialDealCard(
  position: TablePosition,
  indexInHand: number,
  token: number,
  withinWaveIndex: number,
  waveCardCount: number,
  seatOrder: number,
  startDelay: number,
  ownCard: Card | null,
  onArrive: () => void,
): Promise<void> {
  const deck = document.getElementById('dealDeck');
  const target = dealTargetRect(position, indexInHand);
  if (!deck || !target || token !== initialDealToken) return Promise.resolve();

  const source = deck.getBoundingClientRect();
  const card = document.createElement('div');
  if (!ownCard) card.innerHTML = dealBackHTML('deal-flying-card');
  const flying = ownCard
    ? createOwnFlyingDealCard(ownCard)
    : card.firstElementChild as HTMLElement | null;
  if (!flying) return Promise.resolve();

  const compact = window.innerHeight <= 430;
  const startWidth = ownCard ? target.width : compact ? 43 : 54;
  const startHeight = ownCard ? target.height : Math.round(startWidth * 1.42);
  const ownLandingOffsetY = 0;
  const targetX = target.left + target.width / 2;
  const targetY = target.top + target.height / 2 + ownLandingOffsetY;
  const landingTarget = ownCard
    ? new DOMRect(target.left, target.top + ownLandingOffsetY, target.width, target.height)
    : target;
  const sourceX = source.left + source.width / 2;
  const sourceY = source.top + source.height / 2;
  const dx = targetX - sourceX;
  const dy = targetY - sourceY;
  const fanIndex = withinWaveIndex - (waveCardCount - 1) / 2;
  const fixedSpread = [-1, .45, -.45, 1, 0][withinWaveIndex % 5];
  const controlX = position === 'bottom'
    ? dx * .64 + fixedSpread * 8
    : position === 'left'
      ? dx * .52 + fixedSpread * 7
      : position === 'right'
        ? dx * .52 + fixedSpread * 7
        : fixedSpread * 8;
  const controlY = position === 'bottom'
    ? dy * .34 - 18
    : position === 'top'
      ? dy * .62 - 6
      : dy * .42 - 16 + fanIndex * 2;
  const rotationDirection = position === 'left' ? -1 : position === 'right' ? 1 : 0;
  const rotationPeak = ownCard ? 3 + (withinWaveIndex % 3) * 2 : rotationDirection * (8 + withinWaveIndex * 1.6);
  const endScale = position === 'bottom' ? 1 : .5;
  flying.style.cssText = `
    position:fixed;left:${sourceX - startWidth / 2}px;top:${sourceY - startHeight / 2}px;
    width:${startWidth}px;height:${startHeight}px;z-index:88;pointer-events:none;
    transform-origin:center;will-change:transform,opacity;
  `;
  document.body.appendChild(flying);

  const flightFrames: Keyframe[] = [0, .52, .6, .65, .75, 1].map(progress => {
    const inverse = 1 - progress;
    const x = 2 * inverse * progress * controlX + progress * progress * dx;
    const y = 2 * inverse * progress * controlY + progress * progress * dy;
    const smooth = progress * progress * (3 - 2 * progress);
    const scale = .58 + (endScale - .58) * smooth;
    const rotation = rotationPeak * Math.sin(Math.PI * progress);
    // 四家飞牌并发创建，但在完全离开中央牌背范围前保持不可见。
    // 因此发牌源位置任何时刻都只会看到 #dealDeck 这一张牌。
    const departureOpacity = progress <= .52 ? 0 : Math.min(1, (progress - .52) / .08);
    const arrivalOpacity = ownCard || progress < .75 ? 1 : Math.max(0, 1 - (progress - .75) / .25);
    const opacity = departureOpacity * arrivalOpacity;
    return {
      transform: `translate3d(${x}px,${y}px,0) rotate(${rotation}deg) scale(${scale})`,
      opacity,
      offset: progress,
    };
  });
  const compactDuration = position === 'top' ? 170 : ownCard ? (waveCardCount === 4 ? 210 : 185) : 190;
  const animation = flying.animate(flightFrames, {
    duration: compactDuration,
    delay: startDelay,
    easing: 'cubic-bezier(.22,.61,.36,1)',
    fill: 'forwards',
  });
  const faceReveal = ownCard
    ? flying.querySelector<HTMLElement>('.deal-own-card-back')?.animate([
      { opacity: 1, offset: 0 },
      { opacity: 1, offset: .649 },
      { opacity: 0, offset: .651 },
      { opacity: 0, offset: 1 },
    ], {
      duration: compactDuration,
      delay: startDelay,
      easing: 'linear',
      fill: 'forwards',
    })
    : null;

  return animation.finished
    .catch(() => undefined)
    .then(async () => {
      if (token !== initialDealToken) {
        flying.remove();
        return;
      }
      if (ownCard && position === 'bottom') {
        animation.cancel();
        faceReveal?.cancel();
        await landOwnDealtCard(flying, indexInHand, landingTarget, token);
        onArrive();
        return;
      }

      onArrive();
      flying.remove();
    });
}

async function gatherAndSortInitialHand(token: number): Promise<void> {
  const handEl = document.getElementById('myHand');
  const rawCards = Array.from(handEl?.querySelectorAll<HTMLElement>('.initial-hand-card') ?? []);
  if (!handEl || rawCards.length === 0 || token !== initialDealToken) {
    dealingVisibleMyHand = null;
    renderMyHand();
    return;
  }

  const layout = initialDealLayoutSnapshot ?? initialHandLayout(rawCards.length);
  const gatherX = (handEl.clientWidth - layout.cardWidth) / 2;
  // 普通手牌由 align-items:flex-end 固定在容器底边；发牌、收拢、展开和排序交接
  // 始终使用同一条底边基线，排序完成后不会再整体向下移动。
  const gatherY = 0;
  const gatherAnimations = rawCards.map(card => {
    const current = stopCardAnimationsAtCurrentPosition(card, handEl);
    return card.animate([
      { transform: `translate3d(${current.x}px,${current.y}px,0) scale(1)` },
      { transform: `translate3d(${gatherX}px,${gatherY}px,0) scale(1)` },
    ], {
      duration: 130,
      easing: 'cubic-bezier(.55,.055,.675,.19)',
      fill: 'forwards',
    });
  });
  await Promise.all(gatherAnimations.map(animation => animation.finished.catch(() => undefined)));
  if (token !== initialDealToken) return;
  gatherAnimations.forEach(animation => animation.cancel());
  rawCards.forEach(card => {
    card.style.transform = `translate3d(${gatherX}px,${gatherY}px,0) scale(1)`;
  });
  // 牌完全遮挡后停顿 80ms，再交换节点顺序。
  await delay(80);
  if (token !== initialDealToken) return;

  const sortedIds = sortHand(myHand).map(card => card.id);
  const sortedCards = [...rawCards].sort(
    (a, b) => sortedIds.indexOf(Number(a.dataset.id)) - sortedIds.indexOf(Number(b.dataset.id)),
  );
  sortedCards.forEach(card => handEl.appendChild(card));
  const sortedLayout = initialDealLayoutSnapshot ?? initialHandLayout(sortedCards.length);
  const spreadAnimations = sortedCards.map((card, index) => {
    const targetX = sortedLayout.startX + index * sortedLayout.step;
    card.style.zIndex = String(index + 1);
    card.dataset.dealX = String(targetX);
    card.style.transform = `translate3d(${targetX}px,${gatherY}px,0)`;
    return card.animate([
      { transform: `translate3d(${gatherX}px,${gatherY}px,0) scale(1)` },
      { transform: `translate3d(${targetX}px,${gatherY}px,0) scale(1)` },
    ], {
      duration: 160,
      delay: Math.abs(index - (sortedCards.length - 1) / 2) * 2,
      easing: 'cubic-bezier(.18,.8,.2,1)',
      fill: 'backwards',
    });
  });
  await Promise.all(spreadAnimations.map(animation => animation.finished.catch(() => undefined)));
  // 给“展开完成”单独保留一个可绘制的稳定帧，再切换普通 flex 布局。
  // 这样最后一段正常展开运动不会和布局交接挤在同一帧里。
  await nextAnimationFrame();
  await nextAnimationFrame();

  const beforeHandoff = new Map(
    sortedCards.map(card => [Number(card.dataset.id), card.getBoundingClientRect()] as const),
  );
  dealingVisibleMyHand = null;
  // 普通手牌自带 transform transition；交接时先禁用，避免它与 FLIP 同时接管 transform。
  handEl.classList.add('deal-handoff');
  handEl.classList.remove('initial-deal-hand');
  sortedCards.forEach((card, index) => {
    card.classList.remove('initial-hand-card');
    card.style.width = '';
    card.style.height = '';
    card.style.position = '';
    card.style.left = '';
    card.style.bottom = '';
    card.style.transform = '';
    card.style.opacity = '';
    card.style.willChange = '';
    card.style.zIndex = String(index + 1);
    card.style.marginLeft = index === 0 ? '' : `${sortedLayout.step - sortedLayout.cardWidth}px`;
    card.dataset.dealX = '';
    card.dataset.dealIndex = '';
  });

  // FLIP 兜底：临时绝对定位布局切换为普通 flex 布局时仍从上一帧的真实位置连续运动。
  const handoffAnimations = sortedCards.flatMap(card => {
    const before = beforeHandoff.get(Number(card.dataset.id));
    if (!before) return [];
    const after = card.getBoundingClientRect();
    const dx = before.left - after.left;
    // 纵向布局在同一个 JS 绘制任务内已经完成，无需再用 FLIP 补间。
    // 旧代码把 before/after 的细小高度差也做成 140ms 动画，视觉上就像排序后整组下沉。
    if (Math.abs(dx) <= .1) return [];
    return [card.animate([
      { transform: `translate3d(${dx}px,0,0)` },
      { transform: 'translate3d(0,0,0)' },
    ], {
      duration: 140,
      easing: 'cubic-bezier(.2,.8,.2,1)',
    })];
  });
  await Promise.all(handoffAnimations.map(animation => animation.finished.catch(() => undefined)));
  handEl.classList.remove('deal-handoff');
  preserveDealtHandOnNextRender = true;
}

async function animateInitialDeal(): Promise<void> {
  const token = ++initialDealToken;
  isInitialDealing = true;
  dealingVisibleMyHand = [];
  dealingCountsBySeat = new Map(seats.map(seat => [seat.seatIndex, 0]));
  selectedCards = [];
  currentTurnSeat = -1;
  isWaitingForAction = false;
  hideAllBtns();
  setText('正在发牌…');

  document.getElementById('table')?.classList.add('initial-dealing');
  const dealStage = document.getElementById('dealStage');
  if (dealStage) dealStage.style.display = '';
  dealStage?.classList.add('visible');

  renderOpponents();
  renderMyInfo();
  renderMyHand();
  setupStableInitialHand();
  document.querySelectorAll('#seatTop .player-box,#seatLeft .player-box,#seatRight .player-box,#myProfile')
    .forEach((el, index) => {
      (el as HTMLElement).style.setProperty('--seat-in-delay', `${index * 70}ms`);
      el.classList.add('deal-seat-enter');
    });
  await nextAnimationFrame();
  await nextAnimationFrame();
  initialDealLayoutSnapshot = initialHandLayout(myHand.length);

  const targets = seats.map(seat => ({
    seat,
    position: getTablePosition(seat.seatIndex),
    count: seat.seatIndex === mySeatIndex ? myHand.length : seat.handCount,
  }));
  const myDealOrder = createVisualDealOrder(myHand);
  const dealStatus = document.querySelector<HTMLElement>('#dealStage .deal-status');
  if (dealStatus) dealStatus.style.display = 'none';

  const rounds = [
    { start: 60, from: 0, to: 5, opponentInterval: 27, localInterval: 40 },
    { start: 400, from: 5, to: 10, opponentInterval: 27, localInterval: 40 },
    { start: 740, from: 10, to: 14, opponentInterval: 35, localInterval: 80 },
  ] as const;
  const seatOffsets: Record<TablePosition, number> = { bottom: 0, left: 5, top: 10, right: 15 };
  const flights: Promise<void>[] = [];

  // 三轮按同一条绝对时间轴调度；四个方向并行，前后轮允许约 20ms 重叠。
  rounds.forEach(round => {
    targets.forEach((item, seatOrder) => {
      const batchEnd = Math.min(round.to, item.count);
      const batchCount = Math.max(0, batchEnd - round.from);
      for (let withinWaveIndex = 0; withinWaveIndex < batchCount; withinWaveIndex++) {
        const cardIndex = round.from + withinWaveIndex;
        const isOwnSeat = item.seat.seatIndex === mySeatIndex;
        const interval = isOwnSeat ? round.localInterval : round.opponentInterval;
        const startDelay = round.start + seatOffsets[item.position] + withinWaveIndex * interval;
        flights.push(flyInitialDealCard(
          item.position,
          cardIndex,
          token,
          withinWaveIndex,
          batchCount,
          seatOrder,
          startDelay,
          isOwnSeat ? myDealOrder[cardIndex] : null,
          () => {
            if (token !== initialDealToken) return;
            dealingCountsBySeat?.set(item.seat.seatIndex, cardIndex + 1);
            if (!isOwnSeat && withinWaveIndex === batchCount - 1) {
              updateStableOpponentCount(item.seat.seatIndex, cardIndex + 1);
            }
          },
        ));
      }
    });
  });
  const layoutTransitions = [
    delay(420).then(() => relayoutOwnDealStage(10, token)),
    delay(760).then(() => relayoutOwnDealStage(myHand.length, token)),
  ];
  await Promise.all([...flights, ...layoutTransitions]);

  if (token !== initialDealToken) return;
  // 最后一张飞牌到达后，中央唯一的发牌牌背立即消失，不参与后续收拢与排序。
  if (dealStage) {
    dealStage.classList.remove('visible');
    dealStage.style.display = 'none';
  }
  await delay(70);
  await gatherAndSortInitialHand(token);
  if (token !== initialDealToken) return;

  dealingCountsBySeat = null;
  initialDealLayoutSnapshot = null;
  isInitialDealing = false;
  document.getElementById('dealStage')?.classList.remove('visible');
  if (dealStatus) dealStatus.style.display = '';
  document.getElementById('table')?.classList.remove('initial-dealing');
  document.querySelectorAll('.deal-seat-enter').forEach(el => el.classList.remove('deal-seat-enter'));
  renderAll();
  addLog(`手牌 ${myHand.length}张：${myHand.map(cardToString).join(' ')}`);

  // 先让 14 张普通手牌完整绘制一帧，再处理红5解放等排队规则消息。
  // 否则删牌和发牌布局交接会挤在同一帧，视觉上像整副牌突然重居中。
  await nextAnimationFrame();
  await nextAnimationFrame();
  if (token !== initialDealToken) return;

  const messages = queuedServerMessages.splice(0);
  messages.forEach(message => onServerMessage(message));
  const requests = queuedActionRequests.splice(0);
  requests.forEach(request => handleActionRequest(request));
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
      const displayedCount = dealingCountsBySeat?.get(seat.seatIndex) ?? seat.handCount;
      if (seat.isEliminated) {
        oppEl.innerHTML = `<div class="opp-card-top"><span class="cnt-badge">完</span></div>`;
      } else if (displayedCount > 0) {
        oppEl.innerHTML = `<div class="opp-card-top"><span class="cnt-badge">${displayedCount}</span></div>`;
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
    countEl.textContent = String((dealingVisibleMyHand ?? myHand).length);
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
  if (isInitialDealing && msg.type !== 'SERVER_GAME_START') {
    queuedServerMessages.push(msg);
    return;
  }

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
      renderOpponents();
      renderMyInfo();
      void animateInitialDeal();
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
  if (isInitialDealing) {
    queuedActionRequests.push(request);
    return;
  }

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

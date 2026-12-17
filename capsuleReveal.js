
/**
 * MINI CRANE — 景品一覧 + カプセル開封演出
 * 会場用景品：特賞3個 / 1等5個 / 2等10個 / 3等15個。
 * 開封ごとに在庫を確定し、同じ結果を再表示しても二重に減らさない。
 */

// ==========================================
// 1. 景品設定
// ==========================================

import { GOLD_RANK, GOLD_KEY, readGold } from "./festivalGold.js?v=festival-gold3";

export const PRIZE_INFO = {
  5: { label: "特賞", prize: "金カプセル限定景品（スタッフへ結果を提示）" },
  1: { label: "1等", prize: "ラテ2袋 ＋ お菓子詰め合わせ" },
  2: { label: "2等", prize: "シャトレーゼ パイショコラ1枚 ＋詰め合わせ" },
  3: { label: "3等", prize: "お菓子詰め合わせ" },
  4: { label: "ハズレ", prize: "キャンディ1個" }
};


// 景品在庫は会場用の同じブラウザ・同じオリジンで共有。
// receipt と在庫を1回の localStorage 書き込みで保存する。
const STOCK_KEY = "mini_crane_festival_prize_stock_v1";
const INITIAL_STOCK = Object.freeze({ 1: 5, 2: 10, 3: 15, 5: 3 });

function newStockState() {
  return { version: 1, goldLimit: 3, remaining: { ...INITIAL_STOCK }, receipt: null };
}

function readStock() {
  const raw = localStorage.getItem(STOCK_KEY);
  if (raw === null) return newStockState();
  const state = JSON.parse(raw);
  // 旧1個版から一度だけ移行。1〜3等、開封記録は維持する。
  const migrate = state?.version === 1 && state.remaining && state.goldLimit === undefined;
  if (migrate) {
    const n = state.remaining[GOLD_RANK];
    if (n === undefined) state.remaining[GOLD_RANK] = 3;
    else if (n === 0 || n === 1) state.remaining[GOLD_RANK] = n + 2;
    // すでに3個設定で作成された在庫(2/3個)はそのまま。
    state.goldLimit = 3;
  }
  if (state?.version !== 1 || !state.remaining ||
      ![1, 2, 3, 5].every(rank =>
        Number.isInteger(state.remaining[rank]) &&
        state.remaining[rank] >= 0 &&
        state.remaining[rank] <= INITIAL_STOCK[rank])) {
    throw new Error("景品在庫データが不正です。");
  }
  const r = state.receipt;
  if (r !== null && (!r || !Array.isArray(r.source) ||
      !Array.isArray(r.results) || r.source.length !== r.results.length ||
      !r.source.every(x => [1, 2, 3, 4, 5].includes(x)) ||
      !r.results.every((x, i) => x === null || x === 4 || x === r.source[i]))) {
    throw new Error("開封記録が不正です。");
  }
  if (migrate) writeStock(state);
  return state;
}

export function hasGrandPrizeStock() {
  try { return readStock().remaining[GOLD_RANK] > 0; } catch { return false; }
}

function writeStock(state) {
  localStorage.setItem(STOCK_KEY, JSON.stringify(state));
}

function prepareReceipt(source) {
  const state = readStock();
  if (state.receipt) {
    if (JSON.stringify(state.receipt.source) !== JSON.stringify(source)) {
      throw new Error("前のプレイヤーの開封記録が残っています。スタッフに確認してください。");
    }
  } else {
    state.receipt = { source: [...source], results: source.map(() => null) };
    writeStock(state);
  }
  return state.receipt.results.map((x, i) => x ?? source[i]);
}

function settleCapsule(i) {
  const state = readStock();
  const receipt = state.receipt;
  if (!receipt || i < 0 || i >= receipt.source.length) {
    throw new Error("開封記録がありません。");
  }
  if (receipt.results[i] !== null) return receipt.results[i];
  const nominal = receipt.source[i];
  const rank = nominal !== 4 && state.remaining[nominal] > 0 && (nominal !== GOLD_RANK || readGold()?.pending) ? nominal : 4;
  if (rank !== 4) state.remaining[rank]--;
  receipt.results[i] = rank;
  writeStock(state);
  refreshPrizeBoard();
  return rank;
}

function finishReceipt() {
  const state = readStock();
  state.receipt = null;
  writeStock(state);
}

export function refreshPrizeBoard() {
  let state;
  try { state = readStock(); } catch { state = null; }
  for (const rank of [5, 1, 2, 3]) {
    const el = document.getElementById(`mini-prize-stock-${rank}`);
    if (!el) continue;
    const n = state?.remaining[rank];
    el.textContent = n === undefined ? "確認不可" : n === 0 ? "終了" : `残り ${n}個`;
    el.classList.toggle("is-sold-out", n === 0);
  }
  const total = document.getElementById("mini-prize-stock-total");
  if (total) total.textContent = state
    ? `当たり景品：残り ${[1, 2, 3, 5].reduce((n, r) => n + state.remaining[r], 0)} / 33個`
    : "在庫を読み込めません。スタッフに確認してください。";
}

function rankLabel(rank) {
  return PRIZE_INFO[rank]?.label ?? "不明";
}

function resultLabel(rank) {
  const info = PRIZE_INFO[rank];

  if (!info) return "不明";

  return info.prize
    ? `${info.label}：${info.prize}`
    : info.label;
}

// ==========================================
// 2. ゲーム画面の景品一覧
// ==========================================

function installPrizeBoard() {
  if (document.getElementById("mini-prize-board")) {
    return;
  }

  const style = document.createElement("style");

  style.id = "mini-prize-board-style";

  style.textContent = `
    .mini-prize-board {
      position: fixed;
      top: 92px;
      right: 13px;
      z-index: 8;
      box-sizing: border-box;
      width: 320px;
      max-width: calc(100vw - 20px);
      max-height: calc(100dvh - 112px);
      overflow-y: auto;
      padding: 0;
      border: 1px solid rgba(255,255,255,.95);
      border-radius: 15px;
      color: #59446a;
      background: rgba(255,250,255,.95);
      box-shadow: 0 8px 24px rgba(66,38,84,.18);
      backdrop-filter: blur(8px);
      font-family: "Yu Gothic",
        "Hiragino Kaku Gothic ProN", sans-serif;
    }

    .mini-prize-board > summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 13px 15px;
      cursor: pointer;
      font-size: 18px;
      font-weight: 900;
      list-style: none;
      user-select: none;
    }

    .mini-prize-board > summary::-webkit-details-marker {
      display: none;
    }

    .mini-prize-board > summary::after {
      content: "▾";
      color: #a27aa5;
    }

    .mini-prize-board:not([open]) > summary::after {
      content: "▸";
    }

    .mini-prize-board > summary:focus-visible {
      outline: 3px solid #a06fcb;
      outline-offset: -3px;
    }

    .mini-prize-board-list {
      display: grid;
      gap: 8px;
      padding: 0 12px 12px;
      margin: 0;
      list-style: none;
    }

    .mini-prize-board-item {
      display: flex;
      gap: 10px;
      align-items: center;
      min-width: 0;
      padding: 10px 10px;
      line-height: 1.45;
      border-radius: 9px;
      background: #f5edf8;
      font-size: 15px;
    }

    .mini-prize-board-rank {
      flex: 0 0 auto;
      min-width: 58px;
      padding: 6px 8px;
      border-radius: 7px;
      text-align: center;
      font-weight: 900;
      color: #37313e;
    }

    .mini-prize-board-rank.rank-1 {
      background: #ffe18a;
    }

    .mini-prize-board-rank.rank-2 {
      background: #d9e2ed;
    }

    .mini-prize-board-rank.rank-3 {
      background: #e5b78f;
    }

    .mini-prize-board-rank.rank-4 {
      background: #dce0e7;
    }

    .mini-prize-board-name {
      min-width: 0;
      overflow-wrap: anywhere;
      font-weight: 750;
    }

    .mini-prize-board-stock {
      display: block;
      margin-top: 5px;
      font-size: 20px;
      font-variant-numeric: tabular-nums;
      font-weight: 900;
      color: #71408b;
    }
    .mini-prize-board-stock.is-sold-out {
      color: #a34b55;
    }
    .mini-prize-board-total {
      padding: 3px 14px 8px;
      font-size: 16px;
      font-weight: 900;
    }

    .mini-prize-board-note {
      padding: 0 14px 13px;
      font-size: 12px;
      line-height: 1.5;
      color: #81708d;
    }

    .reveal-rank.is-miss {
      color: #777b88;
    }

    /* On wide screens keep the stock visible beside the opening dialog. */
    @media (min-width: 1200px) {
      body:has(#capsule-reveal:not([hidden])) .mini-prize-board {
        z-index: 21;
        pointer-events: none;
      }
    }

    @media (min-width: 721px) and (max-width: 1199px) {
      .mini-prize-board {
        top: 116px;
        width: min(300px, 34vw);
        max-height: calc(100dvh - 136px);
      }
      .mini-prize-board-item { font-size: 14px; padding: 8px; gap: 7px; }
      .mini-prize-board-rank { min-width: 48px; padding: 5px; }
      .mini-prize-board-stock { font-size: 18px; }
    }

    @media (max-width: 720px) {
      .mini-prize-board {
        top: 85px;
        right: 7px;
        width: 245px;
        max-width: 64vw;
        max-height: calc(100dvh - 225px);
      }

      .mini-prize-board > summary {
        padding: 8px 10px;
        font-size: 12px;
      }

      .mini-prize-board-item {
        gap: 5px;
        padding: 6px;
        font-size: 12px;
      }

      .mini-prize-board-stock { font-size: 15px; }
      .mini-prize-board-total { font-size: 12px; }
      .mini-prize-board-note { font-size: 10px; }
      .mini-prize-board-list { gap: 5px; padding: 0 8px 8px; }

      .mini-prize-board-rank {
        min-width: 37px;
        padding: 4px;
      }
    }
  `;

  document.head.appendChild(style);

  const board = document.createElement("details");

  board.id = "mini-prize-board";
  board.className = "mini-prize-board";

  // PCは展開、スマホは折り畳んで表示
  board.open = window.innerWidth > 720;

  const header = document.createElement("summary");
  header.textContent = "🎁 景品一覧";

  board.appendChild(header);

  const list = document.createElement("ul");
  list.className = "mini-prize-board-list";

  for (const rank of [5, 1, 2, 3, 4]) {
    const info = PRIZE_INFO[rank];

    const item = document.createElement("li");
    item.className = "mini-prize-board-item";

    const badge = document.createElement("span");
    badge.className =
      `mini-prize-board-rank rank-${rank}`;
    badge.textContent = info.label;

    const name = document.createElement("span");
    name.className = "mini-prize-board-name";

    name.textContent = info.prize || "景品未定";
    if (rank !== 4) {
      const remaining = document.createElement("span");
      remaining.className = "mini-prize-board-stock";
      remaining.id = `mini-prize-stock-${rank}`;
      name.appendChild(remaining);
    }

    item.append(badge, name);
    list.appendChild(item);
  }

  const note = document.createElement("div");
  note.className = "mini-prize-board-note";

  note.textContent = "景品はなくなり次第終了。ハズレでもキャンディ1個！";
  const total = document.createElement("div");
  total.id = "mini-prize-stock-total";
  total.className = "mini-prize-board-total";
  total.setAttribute("aria-live", "polite");
  board.append(list, total, note);
  document.body.appendChild(board);
  refreshPrizeBoard();
  window.addEventListener("storage", event => {
    if (event.key === STOCK_KEY || event.key === GOLD_KEY || event.key === null) refreshPrizeBoard();
  });
}

// ==========================================
// 3. カプセル開封演出
// ==========================================

export function createCapsuleReveal({
  onNextPlayer,
  getMaxPlays = () => 5,
  getNextMaxPlays = getMaxPlays
}) {
  const overlay =
    document.getElementById("capsule-reveal");

  const title =
    document.getElementById("reveal-title");

  const description =
    document.getElementById("reveal-description");

  const stage =
    document.getElementById("reveal-opening-stage");

  const progress =
    document.getElementById("reveal-progress");

  const capsule =
    document.getElementById("reveal-capsule");

  const ticket =
    document.getElementById("reveal-ticket-label");

  const rankResult =
    document.getElementById("reveal-rank");

  const hint =
    document.getElementById("reveal-hint");

  const next =
    document.getElementById("reveal-next");

  const summary =
    document.getElementById("reveal-summary");

  const summaryCount =
    document.getElementById("reveal-summary-count");

  const resultList =
    document.getElementById("reveal-result-list");

  const nextPlayer =
    document.getElementById("reveal-next-player");

  // 景品一覧の表示を追加
  installPrizeBoard();

  // スタッフが披露終了後に開発者ツールから実行するローカル初期化。
  // 通常のゲーム画面にリセットボタンを設置しない。
  window.resetMiniCranePrizeStock = () => {
    try {
      const plays = Number(localStorage.getItem("mini_claw_current_player_plays_v2") || "0");
      const wins = JSON.parse(localStorage.getItem("mini_claw_current_player_wins_v2") || "[]");
      if (!overlay.hidden || plays !== 0 || !Array.isArray(wins) || wins.length) {
        window.alert("先に開封・結果発表を終えて「次の人へ」を押してください。");
        return false;
      }
      if (window.prompt("通常景品在庫を5・10・15に戻す場合は「在庫初期化」と入力") !== "在庫初期化") return false;
      const resetStock = newStockState();
      // 通常景品の在庫初期化でも、会場限定の特賞は復活させない。
      resetStock.remaining[GOLD_RANK] = readStock().remaining[GOLD_RANK];
      writeStock(resetStock);
      refreshPrizeBoard();
      return true;
    } catch (error) {
      window.alert(`在庫初期化に失敗：${error.message}`);
      return false;
    }
  };

  let ranks = [];
  let index = 0;
  let phase = "closed";
  let revealTimer = null;

  function clearTimer() {
    if (revealTimer !== null) {
      clearTimeout(revealTimer);
      revealTimer = null;
    }
  }

  // ==========================================
  // 次のカプセル
  // ==========================================

  function showNextCapsule() {
    clearTimer();
    phase = "closed";

    stage.hidden = false;
    summary.hidden = true;

    capsule.classList.remove("is-open");
    capsule.classList.toggle("is-gold", ranks[index] === GOLD_RANK);
    capsule.disabled = false;

    ticket.textContent = "？";
    rankResult.textContent = "";
    rankResult.className = "reveal-rank";

    progress.textContent =
      `${index + 1} / ${ranks.length}`;

    hint.textContent =
      ranks[index] === GOLD_RANK ? "金カプセルをタップして特賞を開封！" : "黒カプセルをタップして開封！";

    next.hidden = true;

    capsule.focus({
      preventScroll: true
    });
  }

  // ==========================================
  // 結果一覧
  // ==========================================

  function showSummary() {
    clearTimer();
    phase = "summary";

    stage.hidden = true;
    summary.hidden = false;

    title.textContent = "抽選結果発表！";

    description.textContent =
      `${getMaxPlays()}回のプレイ、おつかれさま！`;

    summaryCount.textContent = ranks.length
      ? `獲得カプセル：${ranks.length}個 / ${getMaxPlays()}回`
      : `獲得カプセル：0個 / ${getMaxPlays()}回　またチャレンジ！`;

    resultList.replaceChildren();

    for (const [i, rank] of ranks.entries()) {
      const li = document.createElement("li");
      li.className = `rank-${rank}`;

      const number = document.createElement("span");
      number.className = "result-index";
      number.textContent = `GET ${i + 1}`;

      const award = document.createElement("span");

      // 1〜3等は景品名も表示できる
      // 4は「ハズレ」と表示する
      award.textContent = resultLabel(rank);

      li.append(number, award);
      resultList.appendChild(li);
    }

    nextPlayer.textContent =
      `次の人へ（新しい${getNextMaxPlays()}回）`;

    nextPlayer.focus({
      preventScroll: true
    });
  }

  // ==========================================
  // カプセル開封
  // ==========================================

  function openCapsule() {
    if (phase !== "closed") return;

    let rank;
    try {
      rank = settleCapsule(index);
      ranks[index] = rank;
    } catch (error) {
      hint.textContent = `在庫確認エラー：${error.message} スタッフにお知らせください。`;
      return;
    }

    phase = "opening";
    capsule.disabled = true;
    const info = PRIZE_INFO[rank];

    ticket.textContent = rankLabel(rank);

    capsule.classList.add("is-open");

    hint.textContent = "開封中…";

    clearTimer();

    revealTimer = window.setTimeout(() => {
      revealTimer = null;

      if (phase !== "opening") return;

      phase = "opened";

      rankResult.className =
        `reveal-rank ${
          rank === GOLD_RANK ? "is-gold" : rank === 1
            ? "is-first"
            : rank === 2
              ? "is-second"
              : rank === 4
                ? "is-miss"
                : ""
        }`;

      if (rank === 4) {
        // ハズレ
        rankResult.textContent =
          "😢 ハズレ！";

        hint.textContent =
          "獲得景品：キャンディ1個";

      } else {
        // 1〜3等
        rankResult.textContent =
          `🎉 ${rankLabel(rank)}！`;

        hint.textContent = info.prize
          ? `獲得景品：${info.prize}`
          : "カプセルの中から当たり券が出たよ！";
      }

      next.textContent =
        index === ranks.length - 1
          ? "結果一覧を見る"
          : "次のカプセルへ";

      next.hidden = false;

      next.focus({
        preventScroll: true
      });

    }, 690);
  }

  capsule.addEventListener(
    "click",
    openCapsule
  );

  next.addEventListener("click", () => {
    if (phase !== "opened") return;

    index++;

    if (index >= ranks.length) {
      showSummary();
    } else {
      showNextCapsule();
    }
  });

  nextPlayer.addEventListener("click", () => {
    if (phase !== "summary") return;

    // 結果確定済みの受領記録は次のプレイヤーに交代する時だけ破棄。
    // 保存できなければ交代せず、再試行可能にする。
    try {
      finishReceipt();
    } catch (error) {
      window.alert(`在庫保存に失敗：${error.message}`);
      return;
    }
    hide();
    onNextPlayer();
  });

  // ==========================================
  // 開封画面の表示
  // ==========================================

  function show(wonRanks) {
    if (!overlay.hidden) return;

    // 1等・2等・3等・ハズレだけ有効
    ranks = (
      Array.isArray(wonRanks) ? wonRanks : []
    ).filter(
      v =>
        Number.isInteger(v) &&
        v >= 1 &&
        v <= GOLD_RANK
    );

    try {
      ranks = prepareReceipt(ranks);
    } catch (error) {
      window.alert(`景品在庫の確認に失敗しました：${error.message} スタッフにお知らせください。`);
      return;
    }

    index = 0;
    overlay.hidden = false;

    title.textContent =
      `${getMaxPlays()}回プレイ終了！`;

    description.textContent = ranks.length
      ? `${ranks.length}個ゲット！ まとめて開封しよう！`
      : "今回はカプセルを獲得できなかったよ";

    if (ranks.length === 0) {
      showSummary();
    } else {
      showNextCapsule();
    }
  }

  // ==========================================
  // 開封画面を閉じる
  // ==========================================

  function hide() {
    clearTimer();

    overlay.hidden = true;
    capsule.classList.remove("is-open");

    ranks = [];
    index = 0;
    phase = "closed";
  }

  return {
    show,
    hide,
    isVisible: () => !overlay.hidden
  };
}

// 会場専用：金カプセルは1人最大1個、会場在庫は3個。
export const GOLD_RANK = 5;
export const GOLD_RULES = Object.freeze({ interval: 5, appearance: 1.0, grab: 0.8, lift: 0.8, carry: 0.4 });
export const GOLD_KEY = "mini_crane_festival_gold_v1";
const initial = () => ({ version: 1, completed: 0, offer: false, claimed: false, pending: false });
export function readGold(storage = localStorage) {
  try {
    const raw = storage.getItem(GOLD_KEY);
    const v = raw === null ? initial() : JSON.parse(raw);
    if (v.version !== 1 || !Number.isSafeInteger(v.completed) || v.completed < 0 ||
        ![v.offer,v.claimed,v.pending].every(x => typeof x === 'boolean') || (v.pending && !v.claimed)) throw Error('金カプセル記録が不正');
    return v;
  } catch { return null; }
}
function writeGold(v, storage) { storage.setItem(GOLD_KEY, JSON.stringify(v)); }
export function advanceGold({completed = 0, claw = true, stock = true, random = Math.random, storage = localStorage} = {}) {
  const v = readGold(storage);
  if (!v) return null;
  const before = Math.floor(v.completed / GOLD_RULES.interval);
  if (claw) { v.completed += completed; v.offer = false; }
  // 開封完了後のプレイヤー交代でのみ獲得制限を解除。
  v.pending = false;
  v.claimed = false;
  if (!stock) v.offer = false;
  else if (claw) for (let i = before; i < Math.floor(v.completed / GOLD_RULES.interval); i++) {
    if (random() < GOLD_RULES.appearance) v.offer = true;
  }
  try { writeGold(v, storage); return v; } catch { return null; }
}
export function reserveGold(storage = localStorage) {
  const v = readGold(storage);
  if (!v || v.claimed || !v.offer) return false;
  v.claimed = true; v.pending = true; v.offer = false;
  try { writeGold(v, storage); return true; } catch { return false; }
}
// つかみ・上昇完了・運搬完了の確率は、位置判定に合格した1試行に対する累積値。
export function goldOutcome(random = Math.random) {
  const r = random();
  return r < GOLD_RULES.carry ? 'carry' : r < GOLD_RULES.lift ? 'lift' : r < GOLD_RULES.grab ? 'grab' : 'miss';
}

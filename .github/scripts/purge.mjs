// 소곤 밤 정리. GitHub 예약 실행은 몇 시간씩 늦을 수 있어 실행 시각을 보고 범위를 정한다.
//  - 한국 23시~06시: 전부 정리(밤마다 1회, 정리 표시와 함께 한 번에 기록)
//  - 그 밖의 시간(늦게 실행된 경우): 오늘 오전 6시 이전 대화만 정리, 낮 대화는 유지
const B = "https://ymx-ae932-default-rtdb.firebaseio.com";
const DRY = process.env.DRY_RUN === "1";
const now = DRY && process.env.TEST_NOW ? new Date(process.env.TEST_NOW) : new Date();
const kst = new Date(now.getTime() + 9 * 3600e3); // UTC 필드로 한국 시각을 읽음
const h = kst.getUTCHours();
const tagOf = d => `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
const get = async p => (await fetch(`${B}/${encodeURI(p)}.json`)).json();
const shallow = async p => Object.keys((await (await fetch(`${B}/${encodeURI(p)}.json?shallow=true`)).json()) || {});
const patch = async body => {
  if (DRY) { console.log("[시험 실행] 쓰기 생략", Object.keys(body).length, "항목"); return; }
  const r = await fetch(`${B}/.json`, { method: "PATCH", body: JSON.stringify(body) });
  console.log("HTTP", r.status); if (!r.ok) process.exit(1);
};

console.log("한국 시각", kst.toISOString().replace("Z", "+09:00"));
if (h >= 23 || h < 6) {
  const night = new Date(kst); if (h < 6) night.setUTCDate(night.getUTCDate() - 1);
  const tag = tagOf(night);
  const pn = await get("policy/purgedNight");
  if (pn === tag) { console.log("이미 정리됨", tag); process.exit(0); }
  console.log("밤 정리(전부)", tag);
  await patch({ msg: null, dm: null, meta: null, pinned: null, thread: null, deleted: null, blob: null, "policy/purgedNight": tag });
} else {
  // 오늘 오전 6시(한국) 이전만
  const cut = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), 6) - 9 * 3600e3;
  console.log("늦은 실행 → 오늘 오전 6시 이전 대화만 정리");
  const up = {};
  const sweep = async base => { const d = (await get(base)) || {}; for (const [k, m] of Object.entries(d)) if (m && typeof m === "object" && !m.sys && (m.ts == null || m.ts < cut)) up[`${base}/${k}`] = null; };
  for (const ch of await shallow("msg")) await sweep(`msg/${ch}`);
  for (const k of await shallow("dm")) await sweep(`dm/${k}/msg`);
  for (const ch of await shallow("thread")) for (const p of await shallow(`thread/${ch}`)) await sweep(`thread/${ch}/${p}`);
  await sweep("deleted");
  for (const k of await shallow("blob")) { const t = await get(`blob/${k}/ts`); if (t == null || t < cut) up[`blob/${k}`] = null; } // 큰 동영상 조각
  const pin = (await get("pinned")) || {}; for (const [ch, p] of Object.entries(pin)) if (p && (p.ts == null || p.ts < cut)) up[`pinned/${ch}`] = null;
  const meta = (await get("meta")) || {}; for (const [ch, v] of Object.entries(meta)) if (v && v.last && (v.last.ts == null || v.last.ts < cut)) up[`meta/${ch}/last`] = null;
  console.log("지울 항목", Object.keys(up).length);
  if (Object.keys(up).length) await patch(up);
}

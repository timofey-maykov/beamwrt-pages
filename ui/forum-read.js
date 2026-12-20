// Only reuse the first in-flight read on this navigation. Never persist forum data.
let early, anonymous;
const mirror = location.hostname === "beamwrt-site.pages.dev";
export function voterId() {
  try {
    const id = localStorage.getItem("beam-voter") || crypto.randomUUID();
    localStorage.setItem("beam-voter", id);
    return id;
  } catch {
    return (anonymous ??= crypto.randomUUID());
  }
}

async function primary(payload, signal) {
  for (const ms of [2100, 8500]) {
    try {
      const response = await fetch(mirror ? "https://api.beamwrt.cc/site/public/community" : "https://api.beamwrt.cc/site/community", {
        method: "POST",
        credentials: mirror ? "omit" : "include",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify(payload),
        signal: AbortSignal.any([signal, AbortSignal.timeout(ms)]),
      });
      if (response.status >= 500) continue;
      if (!response.ok) return { error: String(response.status) };
      return { data: await response.json() };
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  return { error: "timeout" };
}

// A second attempt on the same host may reuse the stalled connection.
// Keep the signed-in request alive so a public read cannot log someone out.
async function read(payload, signal) {
  if (mirror) return primary(payload,signal);
  const direct = primary(payload, signal).catch(() => ({ error: "cancelled" }));
  const stop = new AbortController();
  let timer;
  const backup = new Promise((resolve) => {
    timer = setTimeout(async () => {
      try {
        const { action, kind, key, offset, search, status, top, anchor, after } = payload;
        const response = await fetch(
          "https://community.beamwrt.cc/public/community",
          {
            method: "POST",
            credentials: "omit",
            redirect: "error",
            referrerPolicy: "no-referrer",
            headers: { "Content-Type": "text/plain" },
            body: JSON.stringify({
              action,
              kind,
              key,
              offset, anchor, after,
              search,
              status,
              top,category:payload.category,model:payload.model,sort:payload.sort,view:payload.view,
            }),
            signal: AbortSignal.any([
              signal,
              stop.signal,
              AbortSignal.timeout(3700),
            ]),
          },
        );
        if (!response.ok) return resolve(null);
        const data = await response.json();
        if (
          data.admin !== false ||
          data.handle !== null ||
          !Array.isArray(data.rows)
        )
          return resolve(null);
        resolve({ data: { ...data, recovery: direct } });
      } catch {
        resolve(null);
      }
    }, 450);
  });
  try {
    const first = await Promise.race([direct, backup]);
    if (!first) return direct;
    if (first.error === "timeout" && !signal.aborted)
      return (await backup) || first;
    return first;
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
}

export function warm(hash) {
  if (hash !== location.hash || early) return;
  const match = /^#community(?:\/(idea|talk|polls))?$/.exec(hash);
  if (!match) return;
  const kind = match[1] || "talk";
  const controller = new AbortController();
  const id = voterId();
  const first = {
    hash,
    id,
    kind,
    controller,
    time: performance.now(),
    result: read(
      { action: kind === "polls" ? "polls" : "list", kind, id },
      controller.signal,
    ).catch(() => ({ error: "cancelled" })),
  };
  early = first;
  addEventListener(
    "hashchange",
    () => {
      if (early === first) early = null;
      controller.abort();
    },
    { once: true },
  );
}

export async function forumRead(payload, signal) {
  const first = early;
  early = null;
  const reuse =
    first &&
    first.hash === location.hash &&
    first.id === payload.id &&
    first.kind === payload.kind &&
    !payload.key &&
    !payload.manage &&
    !payload.search &&
    !payload.status &&
    !payload.top && !payload.category && !payload.model && !payload.sort && !payload.view &&
    !payload.offset &&
    ["polls", "list"].includes(payload.action) &&
    performance.now() - first.time < 7000;
  if (first && !reuse) first.controller.abort();
  if (reuse)
    signal.addEventListener("abort", () => first.controller.abort(), {
      once: true,
    });
  const result = await (reuse ? first.result : read(payload, signal));
  if (result.error) throw Error(result.error);
  return result.data;
}

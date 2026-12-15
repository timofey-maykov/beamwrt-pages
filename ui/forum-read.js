// Only reuse the first in-flight read on this navigation. Never persist forum data.
let early, anonymous;
export function voterId() {
  try {
    const id = localStorage.getItem("beam-voter") || crypto.randomUUID();
    localStorage.setItem("beam-voter", id);
    return id;
  } catch {
    return (anonymous ??= crypto.randomUUID());
  }
}

async function read(payload, signal) {
  for (const ms of [2100, 8500]) {
    try {
      const response = await fetch("https://api.beamwrt.cc/site/community", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify(payload),
        signal: AbortSignal.any([signal, AbortSignal.timeout(ms)]),
      });
      if (!response.ok) return { error: String(response.status) };
      return { data: await response.json() };
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  return { error: "timeout" };
}

export function warm(hash) {
  if (hash !== location.hash || early) return;
  const match = /^#community(?:\/(idea|talk|polls))?$/.exec(hash);
  if (!match) return;
  const kind = match[1] || "idea";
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
    !payload.top &&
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

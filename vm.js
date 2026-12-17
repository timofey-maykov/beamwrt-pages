import { V86 } from "./libv86.mjs";
let vm,
  serial = "",
  cookie = "";
const encode = new TextEncoder();
function exchange(url, method = "GET", body = new ArrayBuffer(0), type = "") {
  return new Promise((resolve, reject) => {
    const conn = vm.network_adapter.connect(80);
    let connected = false,
      closed = false;
    let timer = setTimeout(() => {
      closed = true;
      reject(Error("connect timeout"));
      conn.close();
    }, 4000);
    const chunks = [];
    conn.on("connect", () => {
      if (closed) return;
      connected = true;
      clearTimeout(timer);
      timer = setTimeout(() => {
        reject(Error("timeout"));
        conn.close();
      }, 30000);
      const headers = [
        method + " " + url + " HTTP/1.0",
        "Host: 192.168.1.1",
        "Connection: close",
        "Accept: */*",
      ];
      if (cookie) headers.push("Cookie: " + cookie);
      if (type) headers.push("Content-Type: " + type);
      if (method === "POST") headers.push("Content-Length: " + body.byteLength);
      const head = encode.encode(headers.join("\r\n") + "\r\n\r\n");
      const packet = new Uint8Array(head.length + body.byteLength);
      packet.set(head);
      packet.set(new Uint8Array(body), head.length);
      conn.write(packet);
    });
    conn.on("data", (bytes) => chunks.push(bytes.slice()));
    function finish() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      if (!chunks.length)
        return reject(Error(connected ? "empty reply" : "connect timeout"));
      const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
      let at = 0;
      for (const c of chunks) {
        bytes.set(c, at);
        at += c.length;
      }
      const sep = bytes.findIndex(
        (x, i) =>
          x === 13 &&
          bytes[i + 1] === 10 &&
          bytes[i + 2] === 13 &&
          bytes[i + 3] === 10,
      );
      if (sep < 0) return reject(Error("no headers"));
      const lines = new TextDecoder().decode(bytes.slice(0, sep)).split("\r\n");
      const status = Number(lines.shift().split(" ")[1]);
      const headers = {};
      for (const line of lines) {
        const i = line.indexOf(":"),
          key = line.slice(0, i).toLowerCase(),
          val = line.slice(i + 1).trim();
        if (key === "set-cookie" && val.startsWith("sysauth"))
          cookie = val.split(";")[0];
        if (
          ["content-type", "content-encoding", "content-disposition"].includes(
            key,
          )
        )
          headers[key] = val;
        if (key === "location" && val.startsWith("/") && !val.startsWith("//"))
          headers.location = val;
      }
      resolve({ status, headers, body: bytes.slice(sep + 4).buffer });
    }
    conn.on("shutdown", () => {
      finish();
      conn.close();
    });
    conn.on("close", finish);
  });
}
async function boot({ theme, lang }) {
  const disk = await fetch("router.bin");
  const buffer = await new Response(
    disk.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  const skins = new Map([
    ["openwrt", "openwrt.org"],
    ["openwrt-2020", "openwrt2020"],
    ...[
      "arrakis",
      "nimbus",
      "volna",
      "maofan",
      "bootstrap",
      "footstrap",
      "material",
    ].map((s) => [s, s]),
  ]);
  // Only change fixed-width defaults in this tab's uncompressed disk.
  const bytes = new Uint8Array(buffer);
  function replaceSlot(marker, value) {
    const key = encode.encode(marker);
    for (
      let pos = bytes.indexOf(key[0]);
      pos >= 0;
      pos = bytes.indexOf(key[0], pos + 1)
    ) {
      if (key.every((b, i) => bytes[pos + i] === b)) {
        bytes.set(encode.encode(value.padEnd(marker.length)), pos);
        return;
      }
    }
    throw Error("Missing Beam WRT disk setting");
  }
  replaceSlot("arrakis          #beam-skin", skins.get(theme) || "arrakis");
  replaceSlot(
    "auto   #beam-lang",
    { ru: "ru", en: "en", zh: "zh_cn" }[lang] || "auto",
  );
  vm = new V86({
    wasm_path: "v86.wasm",
    bios: { url: "seabios.bin" },
    vga_bios: { url: "vgabios.bin" },
    hda: { buffer },
    memory_size: 224 << 20,
    disable_keyboard: true,
    disable_mouse: true,
    disable_speaker: true,
    autostart: false,
    net_device: {
      type: "virtio",
      relay_url: "fetch",
      router_ip: "192.168.1.2",
      vm_ip: "192.168.1.1",
      masquerade: false,
    },
  });
  vm.add_listener(
    "serial0-output-byte",
    (b) => (serial += String.fromCharCode(b)),
  );
  // Avoid filling the virtual NIC with connection attempts during slow boots.
  let bootLog = "", lanReady = false;
  setInterval(() => {
    if (serial) {
      if (!lanReady) {
        bootLog = (bootLog + serial).slice(-4096);
        lanReady = bootLog.includes("(eth0) entered forwarding state");
      }
      postMessage({ serial });
      serial = "";
    }
  }, 70);
  vm.add_listener("emulator-ready", async () => {
    vm.network_adapter.fetch = async () =>
      new Response("Offline", { status: 403 });
    vm.run();
    const deadline = performance.now() + 180000;
    while (!lanReady && performance.now() < deadline)
      await new Promise((r) => setTimeout(r, 250));
    for (;;) {
      await new Promise((r) => setTimeout(r, 2200));
      try {
        const result = await exchange("/cgi-bin/luci/");
        if (
          [200, 403].includes(result.status) &&
          new TextDecoder().decode(result.body).includes("luci_password")
        ) {
          vm.serial0_send("\r");
          postMessage({ ready: true });
          break;
        }
        postMessage({ probe: "HTTP " + result.status });
      } catch (e) {
        postMessage({ probe: e.message });
      }
    }
  });
}
// Static LuCI imports arrive in bursts. On a busy guest, allow a fresh
// connection for a failed asset read, never replay RPCs or form submissions.
async function request(m) {
  const asset = m.method === "GET" && m.url.startsWith("/luci-static/");
  const start = performance.now();
  for (let attempt = 0; ; attempt++) {
    const retry = () =>
      asset && attempt < 2 && performance.now() - start < 12500;
    try {
      const r = await exchange(m.url, m.method, m.body, m.type);
      if (r.status !== 503 || !retry()) return r;
    } catch (error) {
      // An unopened connection cannot have sent a request to the guest.
      if (!(attempt === 0 && error.message === "connect timeout") && !retry())
        throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 200));
  }
}
const pending = [];
let active = 0;
onmessage = async ({ data: m, ports }) => {
  if (m.start) return boot(m).catch((e) => postMessage({ error: String(e) }));
  if (m.input) return vm.serial0_send(m.input);
  if (ports.length) {
    if (active >= 2) await new Promise((resolve) => pending.push(resolve));
    active++;
    try {
      const r = await request(m);
      ports[0].postMessage(r, [r.body]);
    } catch {
      ports[0].postMessage({ status: 503 });
    } finally {
      active--;
      pending.shift()?.();
    }
  }
};

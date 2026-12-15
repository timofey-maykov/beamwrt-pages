// BE7000 MIBIB v4 only. Same offsets and checks as scripts/check-mibib.py.
const block = 0x20000,
  page = 0x800,
  footer = 3 * page;
export const prefixSize = block + footer + 16;
function crc32(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 24;
    for (let i = 0; i < 8; i++)
      crc = (crc << 1) ^ (crc >>> 31 ? 0x04c11db7 : 0);
  }
  return crc >>> 0;
}
export function checkMibib(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const word = (i) => view.getUint32(i, true);
  const copies = [0, block].map((offset) => {
    if (bytes.length < offset + footer + 16) return { offset, error: "short" };
    if (
      word(offset) !== 0xfe569fac ||
      word(offset + 4) !== 0xcd7f127a ||
      word(offset + 8) !== 4
    )
      return { offset, error: "header" };
    const end = offset + footer;
    if (
      word(end) !== 0x9d41bea1 ||
      word(end + 4) !== 0xf1ded2ea ||
      word(end + 8) !== 1
    )
      return { offset, error: "footer" };
    const stored = word(end + 12),
      computed = crc32(bytes.subarray(offset, end));
    return { offset, stored, computed, ok: stored === computed };
  });
  const equal = copies.every((c) => c.ok)
    ? bytes
        .subarray(page, footer)
        .every((v, i) => v === bytes[block + page + i])
    : null;
  return { copies, equal, ok: equal === true };
}
export function bindMibib(root, t) {
  const form = document.createElement("details");
  form.className = "panel pf-crc";
  form.innerHTML = `<summary>${t("Проверить обе копии MIBIB", "Check both MIBIB copies", "验证两份 MIBIB")} · RC06</summary>
 <p>${t("Выберите дамп MIBIB v4 без OOB, браузер сверит обе таблицы и проверит их CRC, файл не сохранится, по этой проверке нельзя решить, можно ли прошивать роутер", "Select a raw MIBIB v4 partition dump without OOB. The check verifies both CRCs and compares tables. It cannot confirm flashing compatibility. The file is not saved.", "选择不含 OOB 的 MIBIB v4 分区备份，检查两份 CRC 并比较分区表。检查不能确定刷写兼容性，文件不会保存。")}</p>
 <input type="file" aria-label="MIBIB v4"><div role="status"></div><a class="textlink" href="#docs/mtd-backup">${t("Как сделать дамп", "Backup guide", "备份指南")} ↗</a>`;
  root.append(form);
  const input = form.querySelector("input"),
    out = form.querySelector("[role=status]");
  const hex = (n, w = 8) => n.toString(16).padStart(w, "0");
  input.onchange = async () => {
    const file = input.files[0];
    out.replaceChildren();
    if (!file) return;
    input.disabled = true;
    try {
      const result = checkMibib(
        new Uint8Array(await file.slice(0, prefixSize).arrayBuffer()),
      );
      for (const c of result.copies) {
        const line = document.createElement("p");
        const why = {
          short: t("Копия обрезана", "Truncated copy", "副本不完整"),
          header: t(
            "Неверный заголовок v4",
            "Invalid v4 header",
            "v4 文件头无效",
          ),
          footer: t("Неверный блок CRC", "Invalid CRC footer", "CRC 尾部无效"),
        };
        line.textContent =
          "0x" +
          hex(c.offset, 5) +
          " · " +
          (c.error
            ? why[c.error]
            : t("записано", "stored", "已存") +
              " " +
              hex(c.stored) +
              " · " +
              t("вычислено", "computed", "计算") +
              " " +
              hex(c.computed) +
              (c.ok ? " ✓" : " ✗"));
        out.append(line);
      }
      const msg = document.createElement("strong");
      msg.textContent = result.ok
        ? t(
            "Обе CRC верны, таблицы совпадают",
            "Both CRCs valid, tables match",
            "两份 CRC 有效，分区表一致",
          )
        : result.equal === false
          ? t(
              "Обе CRC верны, таблицы различаются",
              "Both CRCs valid but tables differ",
              "两份 CRC 有效，但分区表不同",
            )
          : t("Проверка не пройдена", "Check failed", "验证失败");
      out.append(msg);
    } catch {
      out.textContent = t(
        "Не удалось прочитать файл",
        "File read failed",
        "无法读取文件",
      );
    } finally {
      input.disabled = false;
      input.value = "";
    }
  };
}

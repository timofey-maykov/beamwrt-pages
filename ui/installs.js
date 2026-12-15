export async function installs(shadow, { t, lang, icon }) {
  const box = document.createElement("section");
  box.className = "reach";
  box.setAttribute(
    "aria-label",
    t("Установки Beam WRT", "Beam WRT installations", "Beam WRT 安装量"),
  );
  shadow.querySelector(".features").before(box);
  const add = (parent, tag, value, cls = "") => {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = value;
    parent.append(node);
    return node;
  };
  const lead = add(box, "div", "", "reach-lead");
  const label = add(lead, "div", "", "reach-label");
  label.innerHTML = icon("activity");
  label.append(t("Beam WRT в сети", "Beam WRT in use", "Beam WRT 使用情况"));
  const count = add(lead, "strong", "…");
  add(
    lead,
    "span",
    t(
      "Активные установки за 30 дней",
      "Active installs in 30 days",
      "近 30 天活跃安装量",
    ),
  );
  const summary = add(box, "div", "", "reach-summary");
  const note = add(
    box,
    "small",
    t(
      "Учитываются только установки с включённой статистикой, группы от пяти устройств",
      "Only opt-in installations count. Groups appear from five devices.",
      "仅统计自愿参加的设备，至少五台设备才显示分组。",
    ),
  );
  const format = (n) => new Intl.NumberFormat(lang).format(n);
  try {
    const response = await fetch("https://api.beamwrt.cc/site/installs", {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (
      data.days !== 30 ||
      !Number.isSafeInteger(data.active) ||
      data.active < 0
    )
      throw Error();
    count.textContent = data.active
      ? format(data.active)
      : t("Ждём данные", "No reports yet", "暂无数据");
    if (data.active < 5) count.classList.add("reach-empty");
    if (!data.models.length && !data.versions.length) {
      summary.classList.add("reach-wait");
      add(summary, "b", t("Как участвовать", "How to participate", "如何参与"));
      add(
        summary,
        "span",
        t(
          "В сборках с поддержкой статистики включите её в LuCI, роутер отправит модель, версию и случайный код установки",
          "In supported builds, opt in through LuCI to share your model, version and random installation ID.",
          "在支持的版本中，可在 LuCI 开启统计，发送型号、版本和随机安装标识。",
        ),
      );
    } else {
      for (const [title, rows] of [
        [t("Модели", "Models", "型号"), data.models],
        [t("Версии", "Versions", "版本"), data.versions],
      ]) {
        const group = add(summary, "div", "", "reach-group");
        add(group, "b", title);
        if (!rows.length)
          add(
            group,
            "span",
            t("Пока мало данных", "Not enough data", "数据不足"),
          );
        for (const { name, count: n } of rows.slice(0, 5)) {
          const item = add(group, "div", "", "reach-row");
          add(item, "span", name === "rc06" ? "Xiaomi BE7000" : name);
          add(item, "strong", format(n));
          const bar = add(item, "i", "");
          bar.style.setProperty(
            "--part",
            Math.round((n * 100) / data.active) + "%",
          );
        }
      }
    }
  } catch {
    count.textContent = t("Нет связи", "Offline", "暂不可用");
    count.classList.add("reach-empty");
    note.hidden = true;
    const retry = add(
      summary,
      "button",
      t("Загрузить статистику ещё раз", "Retry statistics", "重新加载统计"),
      "btn",
    );
    retry.onclick = () => {
      box.remove();
      installs(shadow, { t, lang, icon });
    };
  }
}

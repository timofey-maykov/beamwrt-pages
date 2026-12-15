// Draw a family of phase-shifted beams once; the short entrance is CSS only.
const canvas = document.querySelector("canvas"),
  ctx = canvas.getContext("2d");
canvas.width = 1900;
canvas.height = 1160;
ctx.scale(2, 2);
let seed = 71;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const glow = (x, y, w, h, color) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w, h);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, color);
  light.addColorStop(1, "rgba(0,30,150,0)");
  ctx.fillStyle = light;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
};
ctx.globalCompositeOperation = "lighter";
glow(510, 300, 430, 270, "#052a8260");
glow(733, 158, 310, 210, "#1236c447");
glow(384, 365, 230, 160, "#0074ff48");
for (let i = 0; i < 1550; i++) {
  const x = rnd() * 950,
    y = rnd() * 580,
    r = rnd() ** 4 * 1.15 + 0.2;
  ctx.fillStyle = "rgba(90,180,255," + (0.1 + 0.58 * rnd()) + ")";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fill();
  if (r > 1.2) glow(x, y, 7, 7, "#348aff8a");
}
for (let k = 0; k < 3; k++) {
  const n = [104, 68, 42][k];
  const gradient = ctx.createLinearGradient(40, 0, 905, 0);
  const colors = [
    ["#0629cb00", "#1555ff", "#17dfff", "#137aff", "#553dff"],
    ["#2821fd00", "#363fff", "#0c85ff", "#445bff", "#924fff"],
    ["#003ccc00", "#0855ff", "#029cff", "#1168ff", "#1658ff"],
  ];
  colors[k].forEach((c, i) =>
    gradient.addColorStop([0, 0.26, 0.5, 0.76, 1][i], c),
  );
  for (let i = 0; i <= n; i++) {
    const a = i / n,
      s = Math.sin(a * Math.PI),
      b = 1 - a;
    ctx.beginPath();
    ctx.moveTo(0, 320 + 110 * a);
    if (!k) {
      ctx.bezierCurveTo(
        240,
        294 + a * 208,
        320,
        518 - a * 29,
        495,
        270 + a * 80,
      );
      ctx.bezierCurveTo(
        680,
        -12 + a * 288,
        720,
        30 + a * 324,
        990,
        155 + a * 85,
      );
    } else if (k === 1) {
      ctx.bezierCurveTo(
        285,
        80 + a * 440,
        480,
        686 - 110 * a,
        695,
        340 - 137 * a,
      );
      ctx.bezierCurveTo(
        835,
        95 + 260 * a,
        890,
        98 + 285 * a,
        985,
        120 + 235 * a,
      );
    } else {
      ctx.bezierCurveTo(
        330,
        525 - a * 350,
        415,
        50 + 360 * a,
        645,
        307 + 70 * a,
      );
      ctx.bezierCurveTo(
        820,
        516 - 158 * a,
        870,
        482 - a * 360,
        990,
        415 - a * 310,
      );
    }
    ctx.strokeStyle = gradient;
    ctx.globalAlpha =
      (!k ? 0.73 : k === 1 ? 0.42 : 0.27) * (0.26 + 0.74 * b * b);
    ctx.lineWidth = i % 13 === 0 ? 1.45 : 0.63;
    ctx.stroke();
    if (i % 4 === 0) {
      ctx.lineWidth = 7;
      ctx.globalAlpha *= 0.095;
      ctx.stroke();
    }
  }
}

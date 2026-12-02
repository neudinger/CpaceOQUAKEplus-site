export const diagramWidth = 180;
export const diagramHeight = 74;

export function drawOperation(ctx, kind, progress, accent, result) {
  const muted = '#516785';
  const guide = '#3b4e69';
  const p = Math.max(0, Math.min(1, progress));
  const mix = (start, end) => start + (end - start) * p;

  function stroke(points, color = muted, width = 1.15) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.stroke();
  }

  function box(x, y, width, height, color = muted) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.15;
    ctx.strokeRect(x, y, width, height);
  }

  function circle(x, y, radius, color, filled = true) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (filled) {
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.15;
      ctx.stroke();
    }
  }

  function opacity(alpha, draw) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    draw();
    ctx.restore();
  }

  function arrow(start, end, color = muted) {
    stroke([start, end], color);
    const [x, y] = end;
    const angle = Math.atan2(y - start[1], x - start[0]);
    const tipLength = Math.min(5, Math.hypot(x - start[0], y - start[1]) * 0.6);
    const tip = (offset) => [
      x - tipLength * Math.cos(angle + offset),
      y - tipLength * Math.sin(angle + offset),
    ];
    stroke([tip(0.52), end, tip(-0.52)], color);
  }

  function check(x, y, color, width = 1.5) {
    stroke([[x - 5, y], [x - 1, y + 4], [x + 6, y - 5]], color, width);
  }

  function resultMark(x, y) {
    const rejected = result === 'rejected';
    const color = rejected ? '#ffab9d' : accent;
    opacity(0.22 + 0.78 * p, () => circle(x, y, 10, result ? color : muted, false));
    const strength = Math.max(0, 2 * p - 1);
    if (!result || !strength) return;
    opacity(strength, () => {
      if (rejected) {
        stroke([[x - 3.5, y - 3.5], [x + 3.5, y + 3.5]], color, 1.65);
        stroke([[x + 3.5, y - 3.5], [x - 3.5, y + 3.5]], color, 1.65);
      } else {
        check(x, y, color, 1.9);
      }
    });
  }

  function curve() {
    stroke([[18, 37], [161, 37]], guide);
    stroke([[82, 8], [82, 66]], guide);

    function point(t, direction) {
      const x = -1.324717957 + 3.094717957 * t;
      const y = Math.sqrt(Math.max(0, x ** 3 - x + 1));
      return [32 + 117 * t, 37 + direction * 11.6 * y];
    }

    for (const direction of [-1, 1]) {
      const branch = Array.from({ length: 49 }, (_, i) => point(i / 48, direction));
      stroke(branch, muted, 1.35);
    }

    const start = 0.24;
    const end = mix(start, 0.88);
    const trail = Array.from({ length: 25 }, (_, i) => point(start + (end - start) * i / 24, -1));
    opacity(0.65, () => stroke(trail, accent, 1.7));
    circle(...point(start, -1), 2.3, muted, false);
    circle(...point(end, -1), 3.1, accent);
    opacity(0.35, () => circle(...point(end, -1), 5.4, accent, false));
  }

  function lattice() {
    const point = (column, row) => [29 + column * 18 + row * 9, 55 - row * 12];
    for (let row = 0; row <= 3; row++) {
      stroke([point(0, row), point(5, row)], guide);
    }
    for (let column = 0; column <= 5; column++) {
      stroke([point(column, 0), point(column, 3)], guide);
      for (let row = 0; row <= 3; row++) circle(...point(column, row), 1.55, muted);
    }

    const start = point(3, 1);
    const end = [start[0] + 14 * p, start[1] - 16 * p];
    opacity(0.75, () => arrow(start, end, accent));
    circle(...start, 3.2, muted, false);
    circle(...end, 3.1, accent);
    opacity(0.35, () => circle(...end, 5.4, accent, false));
  }

  function hash() {
    const rows = [19, 37, 55];
    for (const y of rows) {
      box(19, y - 5, 24, 10);
      stroke([[24, y], [33, y]], muted);
      stroke([[43, y], [52, y], [69, 37], [81, 37]], guide);
      const travel = Math.min(1, p * 1.7);
      const x = 43 + 37 * travel;
      const merge = Math.max(0, Math.min(1, (x - 52) / 17));
      opacity(1 - 0.45 * p, () => circle(x, y + (37 - y) * merge, 1.8, accent));
    }

    box(81, 23, 33, 28);
    arrow([114, 37], [134, 37]);
    const digestStrength = Math.max(0, p * 2 - 1);
    opacity(0.24 + 0.76 * digestStrength, () => {
      box(136, 27, 24, 20, accent);
      for (const y of [33, 37, 41]) stroke([[141, y], [154, y]], accent);
    });
    opacity(0.35 + p * 0.65, () => {
      stroke([[98, 29], [106, 37], [98, 45], [90, 37], [98, 29]], accent);
      circle(98, 37, 1.8, accent);
    });
  }

  function mask() {
    function row(x, y, selected, strength) {
      for (let i = 0; i < 6; i++) {
        const cell = x + 9 * i;
        box(cell, y - 4, 6, 8);
        if (selected.includes(i)) {
          opacity(strength, () => stroke([[cell + 3, y - 1], [cell + 3, y + 1]], accent, 2));
        }
      }
    }

    row(17, 22, [0, 3, 4], 0.65);
    row(17, 52, [1, 3, 5], 0.65);
    stroke([[69, 22], [77, 22], [84, 31]], muted);
    stroke([[69, 52], [77, 52], [84, 43]], muted);
    opacity(0.45 + 0.55 * p, () => {
      circle(91, 37, 9.5, accent, false);
      stroke([[86, 37], [96, 37]], accent);
      stroke([[91, 32], [91, 42]], accent);
    });
    arrow([101, 37], [112, 37]);
    row(114, 37, [0, 1, 4, 5], 0.15 + 0.85 * p);
  }

  function read() {
    box(19, 23, 102, 28);
    const columns = [19, 42, 64, 86, 121];
    for (const x of columns.slice(1, -1)) stroke([[x, 23], [x, 51]], guide);
    for (const x of columns.slice(0, -1)) {
      stroke([[x + 5, 34], [x + 13, 34]], muted);
      stroke([[x + 5, 40], [x + 10, 40]], guide);
    }

    const scan = mix(20, 120);
    opacity(0.3, () => stroke([[scan, 27], [scan, 47]], accent, 6));
    stroke([[scan, 25], [scan, 49]], accent, 1.4);
    if (result === 'rejected') {
      resultMark(148, 37);
      return;
    }
    for (const y of [23, 37, 51]) {
      stroke([[144, y], [162, y]], muted);
      const strength = Math.max(0, Math.min(1, (p - (y - 23) / 48) * 2));
      if (result === 'accepted' && strength) {
        opacity(strength, () => check(135, y, accent, 1.25));
      } else {
        circle(135, y, 1.4, guide);
      }
    }
  }

  function random() {
    circle(38, 37, 13, muted, false);
    circle(38, 37, 6, muted, false);
    circle(38, 37, 2, accent);
    arrow([54, 37], [75, 37]);
    box(80, 14, 81, 46, guide);

    const points = [
      [89, 36], [99, 24], [102, 52], [110, 31], [116, 46], [121, 21],
      [127, 33], [130, 53], [138, 25], [141, 43], [151, 34], [151, 51],
    ];
    for (const [i, [x, y]] of points.entries()) {
      const delay = (i % 4) * 0.1;
      const movement = Math.max(0, Math.min(1, (p - delay) / (1 - delay)));
      opacity(0.25 + 0.75 * movement, () => {
        circle(82 + (x - 82) * movement, 37 + (y - 37) * movement, i % 3 ? 1.6 : 2.2, accent);
      });
    }
  }

  function compare() {
    for (const y of [23, 51]) {
      box(19, y - 8, 52, 16);
      for (const [offset, length] of [[6, 5], [16, 8], [29, 4], [39, 7]]) {
        stroke([[19 + offset, y], [19 + offset + length, y]], muted, 1.65);
      }
    }

    stroke([[71, 23], [82, 23], [91, 31]], guide);
    stroke([[71, 51], [82, 51], [91, 43]], guide);
    circle(98, 37, 9.5, muted, false);
    for (const y of [34.5, 39.5]) stroke([[94, y], [102, y]], muted, 1.5);
    arrow([108, 37], [135, 37]);
    resultMark(148, 37);
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (kind) {
    case 'curve': curve(); break;
    case 'lattice': lattice(); break;
    case 'hash': hash(); break;
    case 'mask': mask(); break;
    case 'read': read(); break;
    case 'random': random(); break;
    case 'compare': compare(); break;
    case 'hybrid':
      ctx.save();
      ctx.translate(-2, 18);
      ctx.scale(0.53, 0.53);
      curve();
      ctx.restore();
      ctx.save();
      ctx.translate(85, 18);
      ctx.scale(0.53, 0.53);
      lattice();
      ctx.restore();
      if (result === 'rejected') resultMark(162, 58);
      break;
    default:
      for (let i = 0; i < 5; i++) circle(66 + 12 * i, 37, i === 2 ? 2 : 1.35, muted);
  }
  ctx.restore();
}

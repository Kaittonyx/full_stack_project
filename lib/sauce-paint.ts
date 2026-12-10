// «Кисть» для соуса: пользователь сам размазывает соус по пицце курсором.
// Соус рисуется на <canvas> поверх теста. Каждое движение оставляет мягкие круглые
// «мазки» — полупрозрачные, поэтому, как и настоящий соус, его надо развезти
// в несколько проходов, чтобы слой стал плотным.
//
// Холст квадратный, SIZE×SIZE точек, и растянут на всю пиццу.
// Координаты мазков — в процентах от пиццы (0..100), как у кусочков начинки.

export const SIZE = 600; // разрешение холста
export const BRUSH = 9; // радиус мазка, % от пиццы
const STRENGTH = 0.32; // насколько плотный один мазок (0..1)

// "#d23a22" → [210, 58, 34]
function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Один круглый мазок с мягким краем
function dab(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  const [r, g, b] = rgb(color);
  const px = (x / 100) * SIZE;
  const py = (y / 100) * SIZE;
  const radius = (BRUSH / 100) * SIZE;
  const grad = ctx.createRadialGradient(px, py, 0, px, py, radius);
  grad.addColorStop(0, `rgba(${r},${g},${b},${STRENGTH})`);
  grad.addColorStop(0.6, `rgba(${r},${g},${b},${STRENGTH * 0.7})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(px, py, radius, 0, Math.PI * 2);
  ctx.fill();
}

// Мазок от точки from до точки to: ставим мазки часто, чтобы линия была сплошной,
// даже если курсор за кадр пролетел далеко
export function stroke(
  ctx: CanvasRenderingContext2D,
  from: { x: number; y: number },
  to: { x: number; y: number },
  color: string,
) {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const gap = BRUSH / 4;
  const count = Math.max(1, Math.ceil(dist / gap));
  for (let i = 1; i <= count; i++) {
    dab(ctx, from.x + ((to.x - from.x) * i) / count, from.y + ((to.y - from.y) * i) / count, color);
  }
}

// Перекрасить уже размазанный соус в другой цвет (сменили соус в «половнике»)
export function recolor(ctx: CanvasRenderingContext2D, color: string) {
  ctx.save();
  ctx.globalCompositeOperation = "source-in"; // красим только там, где соус уже есть
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.restore();
}

// Залить всю пиццу соусом сразу (кнопка «Размазать за меня»)
export function fillAll(ctx: CanvasRenderingContext2D, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, SIZE, SIZE);
}

export function clear(ctx: CanvasRenderingContext2D) {
  ctx.clearRect(0, 0, SIZE, SIZE);
}

// Какая часть пиццы покрыта соусом, в процентах.
// radius — радиус места под соус (без борта), в % от пиццы.
// Проверяем не каждую точку, а сетку через 6 точек — это быстро и достаточно точно.
// Точка считается покрытой, если соус в ней достаточно плотный.
export function coverage(ctx: CanvasRenderingContext2D, radius: number): number {
  const data = ctx.getImageData(0, 0, SIZE, SIZE).data;
  const c = SIZE / 2;
  const rPx = (radius / 100) * SIZE;
  let inside = 0;
  let covered = 0;
  for (let y = 0; y < SIZE; y += 6) {
    for (let x = 0; x < SIZE; x += 6) {
      if (Math.hypot(x - c, y - c) > rPx) continue;
      inside++;
      if (data[(y * SIZE + x) * 4 + 3] > 150) covered++; // [3] — прозрачность точки
    }
  }
  return inside ? Math.round((covered / inside) * 100) : 0;
}

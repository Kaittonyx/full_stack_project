// «Кисть» для соуса: пользователь сам размазывает соус по пицце курсором.
//
// У каждого соуса свой прозрачный холст (<canvas>), холсты лежат стопкой.
// Мазок соусом рисует на его холсте и в том же месте понемногу стирает остальные соусы,
// поэтому новый соус постепенно вытесняет старый — так можно сделать пиццу «половинками».
// Ластик (соус не выбран) только стирает.
//
// Мазки полупрозрачные: как настоящий соус, его надо развезти в несколько проходов.
// Холст квадратный, SIZE×SIZE точек, растянут на всю пиццу.
// Координаты мазков — в процентах от пиццы (0..100), как у кусочков начинки.

export const SIZE = 600; // разрешение холста
export const BRUSH = 9; // радиус мазка, % от пиццы
const STRENGTH = 0.32; // насколько плотный один мазок (0..1)

type Ctx = CanvasRenderingContext2D;
type Point = { x: number; y: number };

// "#d23a22" → [210, 58, 34]
function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Круглое пятно с мягким краем. Цвет важен только для рисования,
// при стирании важна лишь прозрачность.
function blot(ctx: Ctx, p: Point, color: string) {
  const [r, g, b] = rgb(color);
  const px = (p.x / 100) * SIZE;
  const py = (p.y / 100) * SIZE;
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

// Стереть пятно: "destination-out" убирает то, что уже нарисовано
function rub(ctx: Ctx, p: Point) {
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  blot(ctx, p, "#000000");
  ctx.restore();
}

// Мазок от from до to. paint — холст выбранного соуса (null — это ластик),
// others — холсты остальных соусов, с них соус в этом месте стирается.
// Пятна ставим часто, чтобы линия была сплошной, даже если курсор за кадр пролетел далеко.
export function stroke(paint: Ctx | null, others: Ctx[], color: string, from: Point, to: Point) {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const count = Math.max(1, Math.ceil(dist / (BRUSH / 4)));
  for (let i = 1; i <= count; i++) {
    const p = { x: from.x + ((to.x - from.x) * i) / count, y: from.y + ((to.y - from.y) * i) / count };
    if (paint) blot(paint, p, color);
    for (const ctx of others) rub(ctx, p);
  }
}

// Залить всю пиццу одним соусом (кнопка «Размазать за меня»)
export function fillAll(paint: Ctx, others: Ctx[], color: string) {
  for (const ctx of others) clear(ctx);
  paint.fillStyle = color;
  paint.fillRect(0, 0, SIZE, SIZE);
}

export function clear(ctx: Ctx) {
  ctx.clearRect(0, 0, SIZE, SIZE);
}

// Какую часть пиццы покрывает соус на этом холсте, в процентах.
// radius — радиус места под соус (без борта), в % от пиццы.
// Проверяем не каждую точку, а сетку через 6 точек — это быстро и достаточно точно.
// Точка считается покрытой, если соус в ней достаточно плотный.
export function coverage(ctx: Ctx, radius: number): number {
  const data = ctx.getImageData(0, 0, SIZE, SIZE).data;
  const c = SIZE / 2;
  const rPx = (radius / 100) * SIZE;
  let inside = 0;
  let covered = 0;
  for (let y = 0; y < SIZE; y += 6) {
    for (let x = 0; x < SIZE; x += 6) {
      if (Math.hypot(x - c, y - c) > rPx) continue;
      inside++;
      if (data[(y * SIZE + x) * 4 + 3] > 150) covered++; // [3] — непрозрачность точки
    }
  }
  return inside ? Math.round((covered / inside) * 100) : 0;
}

// Простая «игровая» физика для конструктора пиццы.
// Кусочки начинки — это круглые тела, которые скользят по сыру, крутятся по инерции,
// отскакивают от борта пиццы и расталкивают друг друга.
//
// Координаты — в процентах от ширины пиццы (0..100, центр пиццы — 50/50),
// поэтому при смене размера пиццы кусочки сами масштабируются вместе с ней.
// Здесь нет React и браузерных API: только математика, её легко проверить отдельно.

export interface Body {
  uid: number;
  x: number; // %
  y: number; // %
  vx: number; // скорость, % в секунду
  vy: number;
  angle: number; // поворот, градусы
  spin: number; // скорость вращения, градусы в секунду
  r: number; // радиус кусочка, %
}

// ===== Настройки «ощущений». Меняя их, можно сделать сыр более скользким или липким =====

export const PIECE_RADIUS = 3.4; // радиус кусочка для столкновений, % (кусочек рисуется ~7.5% шириной)
const SLIDE_DRAG = 2.4; // насколько быстро гаснет скольжение (чем больше, тем «липче» сыр)
const SLIDE_FRICTION = 18; // постоянное трение: окончательно останавливает кусочек
const SPIN_DRAG = 1.3; // как быстро гаснет вращение
const SPIN_FRICTION = 30;
const WALL_BOUNCE = 0.45; // упругость борта: 0 — прилипает, 1 — отскакивает без потерь
const PIECE_BOUNCE = 0.3; // упругость удара кусочков друг о друга
const WALL_SPIN = 2.2; // удар о борт по касательной закручивает кусочек
export const MAX_THROW_SPEED = 260; // максимальная скорость броска, %/с

// Насколько близко к краю может лежать центр кусочка: борт теста + запас.
// У тонкого теста борт узкий, у пышного и сырного — широкий.
const CRUST: Record<string, number> = { thin: 3.5, classic: 6, fluffy: 9, "cheese-crust": 9 };
export function wallRadius(doughId: string): number {
  return 50 - (CRUST[doughId] ?? 6) - 2.4 - PIECE_RADIUS + 0.5;
}

// Уменьшаем величину на трение, но не «проскакиваем» через ноль
function slowDown(value: number, drag: number, friction: number, dt: number): number {
  const v = value * Math.exp(-drag * dt);
  const after = Math.abs(v) - friction * dt;
  return after <= 0 ? 0 : Math.sign(v) * after;
}

// Ограничить скорость броска, чтобы кусочек не улетал как пуля
export function clampSpeed(vx: number, vy: number, max = MAX_THROW_SPEED): [number, number] {
  const speed = Math.hypot(vx, vy);
  if (speed <= max) return [vx, vy];
  return [(vx / speed) * max, (vy / speed) * max];
}

// Один шаг симуляции длиной dt секунд. Возвращает true, если что-то ещё движется.
export function step(bodies: Body[], dt: number, wall: number): boolean {
  let moving = false;

  // 1. Скольжение и вращение с трением
  for (const b of bodies) {
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 0) {
      const next = slowDown(speed, SLIDE_DRAG, SLIDE_FRICTION, dt);
      b.vx = (b.vx / speed) * next;
      b.vy = (b.vy / speed) * next;
    }
    b.spin = slowDown(b.spin, SPIN_DRAG, SPIN_FRICTION, dt);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle = (b.angle + b.spin * dt) % 360;
    if (b.vx !== 0 || b.vy !== 0 || b.spin !== 0) moving = true;
  }

  // 2. Кусочки не налезают друг на друга: раздвигаем и обмениваемся импульсом.
  // Два прохода — чтобы «кучка» из нескольких кусочков расходилась ровнее.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i];
        const b = bodies[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        const minDist = a.r + b.r;
        if (dist >= minDist) continue;
        if (dist < 0.0001) {
          // Лежат точно друг на друге — раздвигаем в случайную сторону
          const angle = ((a.uid * 97 + b.uid * 31) % 360) * (Math.PI / 180);
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          dist = 1;
        }
        const nx = dx / dist;
        const ny = dy / dist;
        const push = (minDist - dist) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;

        // Скорость сближения вдоль линии удара
        const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (closing > 0) {
          const impulse = ((1 + PIECE_BOUNCE) * closing) / 2;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;
          // Удар чуть-чуть закручивает оба кусочка в разные стороны
          a.spin -= impulse * 1.5;
          b.spin += impulse * 1.5;
        }
        moving = true;
      }
    }
  }

  // 3. Борт пиццы — круглая стенка
  for (const b of bodies) {
    const dx = b.x - 50;
    const dy = b.y - 50;
    const dist = Math.hypot(dx, dy);
    if (dist <= wall) continue;
    const nx = dx / dist;
    const ny = dy / dist;
    b.x = 50 + nx * wall;
    b.y = 50 + ny * wall;
    const outward = b.vx * nx + b.vy * ny; // скорость «в борт»
    if (outward > 0) {
      const along = -b.vx * ny + b.vy * nx; // скорость вдоль борта
      b.vx -= (1 + WALL_BOUNCE) * outward * nx;
      b.vy -= (1 + WALL_BOUNCE) * outward * ny;
      b.spin += along * WALL_SPIN;
    }
    moving = true;
  }

  return moving;
}

// ===== Кусочек в руке (тянем курсором) =====
// Здесь координаты в пикселях экрана: кусочек ещё не лежит на пицце.

export interface Held {
  x: number; // где кусочек сейчас, px
  y: number;
  vx: number; // его скорость, px/с
  vy: number;
  angle: number;
  spin: number; // градусы/с
}

const FOLLOW = 28; // как плотно кусочек следует за курсором (меньше — «тяжелее»)
const SPIN_PER_SPEED = 0.55; // сколько градусов/с вращения даёт 1 px/с скорости
const SPIN_UP = 7; // как быстро кусочек раскручивается при движении
const SPIN_COAST = 1.1; // как медленно он затихает, когда курсор остановился
const MAX_SPIN = 900;

// Двигаем кусочек к курсору. Курсор дёрнули — кусочек раскрутился;
// курсор остановили — кусочек ещё крутится по инерции и постепенно замирает.
export function follow(h: Held, pointerX: number, pointerY: number, dt: number): void {
  const k = 1 - Math.exp(-FOLLOW * dt);
  const nx = h.x + (pointerX - h.x) * k;
  const ny = h.y + (pointerY - h.y) * k;
  if (dt > 0) {
    // Скорость сглаживаем, иначе она «дрожит» от кадра к кадру
    const smooth = 1 - Math.exp(-12 * dt);
    h.vx += ((nx - h.x) / dt - h.vx) * smooth;
    h.vy += ((ny - h.y) / dt - h.vy) * smooth;
  }
  h.x = nx;
  h.y = ny;

  // Вращение «катится» в сторону движения по горизонтали
  const target = Math.max(-MAX_SPIN, Math.min(MAX_SPIN, h.vx * SPIN_PER_SPEED));
  const speedingUp = Math.abs(target) > Math.abs(h.spin) && Math.sign(target) === Math.sign(h.spin || target);
  const rate = speedingUp ? SPIN_UP : SPIN_COAST;
  h.spin += (target - h.spin) * (1 - Math.exp(-rate * dt));
  h.angle = (h.angle + h.spin * dt) % 360;
}

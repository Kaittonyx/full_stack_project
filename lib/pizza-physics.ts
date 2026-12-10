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
export function crustPercent(doughId: string): number {
  return CRUST[doughId] ?? 6;
}
export function wallRadius(doughId: string): number {
  return 50 - crustPercent(doughId) - 2.4 - PIECE_RADIUS + 0.5;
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

// ===== Кусочек в руке: маятник =====
// Кусочек держат за точку у его края (обычно за верх), и он висит под курсором,
// как игрушка на ниточке. Курсор — точка подвеса. Повели курсор — кусочек раскачивается,
// крутите курсор по кругу — кусочек вращается вокруг него, всегда «смотря» верхом на курсор.
//
// Считаем методом Верле: помним, где центр кусочка был в прошлом шаге и где сейчас.
// Разница — это скорость. Потом «подтягиваем» центр к курсору, чтобы ниточка
// всегда была одной длины. Такой способ не «взрывается» даже при резких рывках мыши.
// Координаты здесь в пикселях экрана: кусочек ещё не лежит на пицце.

export interface Held {
  px: number; // точка подвеса (курсор), px
  py: number;
  cx: number; // центр кусочка сейчас
  cy: number;
  prevX: number; // центр кусочка на прошлом шаге
  prevY: number;
  len: number; // длина «ниточки»: от точки хвата до центра кусочка, px
  offset: number; // поворот кусочка относительно ниточки, градусы (0 — держим за верх)
  angle: number; // итоговый поворот кусочка, градусы
  spin: number; // скорость вращения, градусы/с — нужна для броска
  vx: number; // скорость центра, px/с — тоже для броска
  vy: number;
}

const GRAVITY = 6000; // px/с²: тянет кусочек вниз, чтобы он висел под курсором
const AIR = 8; // «вязкость» качелей: как быстро кусочек перестаёт болтаться
const SUBSTEP = 1 / 240; // считаем мелкими шагами — так точнее при быстрых рывках

// Угол ниточки: 0° — кусочек висит прямо под курсором
function ropeAngle(h: Held) {
  return (-Math.atan2(h.cx - h.px, h.cy - h.py) * 180) / Math.PI;
}

// Взять кусочек за его верхнюю часть: центр кусочка оказывается прямо под курсором.
// angle — текущий поворот кусочка (у кусочка с пиццы он уже есть): сохраняем его,
// чтобы кусочек не «щёлкнул» при захвате.
export function grab(pointerX: number, pointerY: number, len: number, angle = 0): Held {
  return {
    px: pointerX,
    py: pointerY,
    cx: pointerX,
    cy: pointerY + len,
    prevX: pointerX,
    prevY: pointerY + len,
    len,
    offset: angle, // ниточка висит вертикально (угол 0), поэтому смещение = текущий поворот
    angle,
    spin: 0,
    vx: 0,
    vy: 0,
  };
}

// Один кадр: точка подвеса переехала к курсору, кусочек качается за ней
export function swing(h: Held, pointerX: number, pointerY: number, dt: number): void {
  if (dt <= 0) return;
  const steps = Math.max(1, Math.round(dt / SUBSTEP));
  const s = dt / steps;
  const keep = Math.exp(-AIR * s); // сколько скорости остаётся после шага
  const fromX = h.px;
  const fromY = h.py;
  const before = h.angle;
  // Точка хвата за кадр приезжает ровно под курсор — без запаздывания
  const toX = pointerX;
  const toY = pointerY;

  for (let i = 1; i <= steps; i++) {
    // Курсор за кадр мог уехать далеко — внутри кадра двигаем подвес по шагам
    const lastX = h.px;
    const lastY = h.py;
    h.px = fromX + ((toX - fromX) * i) / steps;
    h.py = fromY + ((toY - fromY) * i) / steps;

    // Верле: новый центр = центр + скорость + гравитация.
    // Гасим только раскачивание относительно курсора, а не всё движение:
    // так кусочек не отстаёт, когда ведёшь мышь, но быстро перестаёт болтаться.
    const pvx = h.px - lastX; // насколько сдвинулся подвес за шаг
    const pvy = h.py - lastY;
    const vx = pvx + (h.cx - h.prevX - pvx) * keep;
    const vy = pvy + (h.cy - h.prevY - pvy) * keep;
    h.prevX = h.cx;
    h.prevY = h.cy;
    h.cx += vx;
    h.cy += vy + GRAVITY * s * s;

    // Ниточка не растягивается: ставим центр ровно на расстояние len от курсора
    const dx = h.cx - h.px;
    const dy = h.cy - h.py;
    const d = Math.hypot(dx, dy) || 1;
    h.cx = h.px + (dx / d) * h.len;
    h.cy = h.py + (dy / d) * h.len;
  }

  // Скорость центра за последний шаг — с ней кусочек полетит, если его отпустить
  h.vx = (h.cx - h.prevX) / s;
  h.vy = (h.cy - h.prevY) / s;

  // Кусочек всегда повёрнут к курсору той стороной, за которую его держат
  h.angle = ropeAngle(h) + h.offset;
  let turn = h.angle - before;
  turn -= Math.round(turn / 360) * 360; // 359° → −1°: берём короткий путь
  const smooth = 1 - Math.exp(-20 * dt);
  h.spin += (turn / dt - h.spin) * smooth;
}

// ===== Кусочек бросили мимо пиццы: он проваливается сквозь экран =====
// Кусочек «улетает от нас вглубь»: быстро уменьшается, продолжает лететь
// и крутиться по инерции, а в конце тает. Падение ускоряется, как настоящее.

export interface Falling {
  x: number; // px
  y: number;
  vx: number; // px/с
  vy: number;
  angle: number;
  spin: number;
  t: number; // сколько секунд уже падает
}

export const FALL_TIME = 0.7; // секунд до исчезновения

// Возвращает масштаб и прозрачность кусочка; done — пора убрать его со страницы
export function fall(f: Falling, dt: number): { scale: number; opacity: number; done: boolean } {
  f.t += dt;
  const slow = Math.exp(-2.5 * dt); // в «глубине» кусочек замедляется по экрану
  f.vx *= slow;
  f.vy *= slow;
  f.x += f.vx * dt;
  f.y += f.vy * dt;
  f.spin += Math.sign(f.spin || 1) * 360 * dt; // падая, кувыркается всё быстрее
  f.angle = (f.angle + f.spin * dt) % 360;
  const p = Math.min(1, f.t / FALL_TIME);
  const scale = 1.15 * (1 - p * p); // p² — падение ускоряется
  const opacity = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4;
  return { scale, opacity, done: p >= 1 };
}

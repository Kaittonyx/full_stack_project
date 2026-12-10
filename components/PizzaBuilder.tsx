"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import Link from "next/link";
import { addCustomPizza } from "@/lib/cart-actions";
import {
  MAX_PER_INGREDIENT,
  MAX_TOTAL_PIECES,
  PORTION_SIZE,
  calcPrice,
  doughs,
  scoreRecipe,
  sizes,
  type PizzaRecipe,
} from "@/lib/builder";
import { formatPrice } from "@/lib/labels";
import {
  PIECE_RADIUS,
  clampSpeed,
  crustPercent,
  fall,
  grab as grabPiece,
  step,
  swing,
  wallRadius,
  type Body,
  type Falling,
  type Held,
} from "@/lib/pizza-physics";
import {
  BRUSH,
  SIZE as SAUCE_CANVAS,
  clear as clearSauce,
  coverage as sauceCoverage,
  fillAll as fillSauce,
  stroke as sauceStroke,
} from "@/lib/sauce-paint";
import type { Ingredient } from "@/lib/types";

// Кусочек начинки на пицце. Живые координаты кусочка хранит физика (Body),
// а в React — только какой это ингредиент: от этого зависят цена и состав.
interface Piece {
  uid: number;
  ingredientId: string;
}

// Кусочек, который сейчас в руке (тянем курсором)
interface Grab {
  uid: number; // новый номер или номер кусочка, который подняли с пиццы
  ingredientId: string;
  fromPizza: boolean;
  sizePx: number; // размер кусочка в пикселях (как на пицце)
  x: number; // где центр кусочка в момент захвата, px — чтобы в первом кадре он не мигнул в углу
  y: number;
  angle: number;
}

// Кусочек, брошенный мимо пиццы: рисуем, пока он проваливается сквозь экран
interface Faller {
  id: number;
  ingredientId: string;
  sizePx: number;
  start: Falling;
}

const SAUCE_COLORS: Record<string, string> = {
  "i-tomato-sauce": "#d23a22",
  "i-cream-sauce": "#fbf0d9",
  "i-bbq-sauce": "#6e2a12",
  "i-pesto": "#5c8f2c",
  "i-cheese-sauce": "#f2b02f",
  "i-hot-sauce": "#b3130b",
};
const DEFAULT_SAUCE = "#e0643f";

const CHEESE_BG: Record<string, string> = {
  "i-mozzarella": "rgba(255,240,190,.38)",
  "i-cheddar": "rgba(247,166,56,.35)",
};
// Сыр полупрозрачный, чтобы был виден соус, который размазали под ним
const DEFAULT_CHEESE = "rgba(255,228,140,.4)";

const PIECE_SCALE = 0.075; // кусочек рисуется шириной 7.5% от пиццы (как font-size 7.5cqw)
const TAP_MOVE = 6; // сдвиг меньше 6 px — это «нажатие», а не перетаскивание
const TAP_TIME = 300; // мс
const HELD_SCALE = 1.15; // в руке кусочек чуть крупнее — будто приподняли над пиццей
const GRIP = 0.8; // держим на 80% радиуса от центра — то есть почти за самый верх

// Свободное место для кусочка, добавленного кнопкой: пробуем 14 точек и берём ту,
// что дальше всего от остальных кусочков
function freeSpot(bodies: Body[], uid: number, wall: number) {
  let best = { x: 50, y: 50 };
  let bestDist = -1;
  for (let i = 0; i < 14; i++) {
    const t1 = ((uid * 37 + i * 17) % 1000) / 1000;
    const t2 = ((uid * 73 + i * 29) % 1000) / 1000;
    const r = (wall - 1) * Math.sqrt(t1);
    const a = t2 * Math.PI * 2;
    const c = { x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a) };
    const d = bodies.reduce((min, p) => Math.min(min, Math.hypot(p.x - c.x, p.y - c.y)), Infinity);
    if (d > bestDist) {
      best = c;
      bestDist = d;
    }
  }
  return best;
}

// Кусочек на пицце: поворот и позицию пишем прямо в стиль элемента, без перерисовки React
function placeOnPizza(el: HTMLElement, b: Body) {
  el.style.left = `${b.x}%`;
  el.style.top = `${b.y}%`;
  el.style.transform = `translate(-50%, -50%) rotate(${b.angle}deg)`;
}

function PieceFace({ ingredient }: { ingredient: Ingredient }) {
  // Пепперони рисуем кружком: эмодзи 🍖 на пицце выглядит странно
  if (ingredient.id === "i-pepperoni")
    return <span className="pb-pepperoni" aria-hidden="true" />;
  return <span aria-hidden="true">{ingredient.emoji}</span>;
}

export default function PizzaBuilder({
  ingredients,
}: {
  ingredients: Ingredient[];
}) {
  const sauces = ingredients.filter((i) => i.type === "sauce");
  const cheeses = ingredients.filter((i) => i.type === "cheese");
  const meats = ingredients.filter((i) => i.type === "meat");
  const veggies = ingredients.filter((i) => i.type === "vegetable");
  const byId = new Map(ingredients.map((i) => [i.id, i]));

  const [doughId, setDoughId] = useState("classic");
  const [size, setSize] = useState(30);
  // Соус «в половнике»: им пользователь размазывает пиццу курсором
  // null — в руке ластик: кисть стирает любой соус
  const [sauceId, setSauceId] = useState<string | null>(sauces[0]?.id ?? null);
  // Сколько % пиццы покрывает каждый соус: { "i-tomato-sauce": 48, "i-pesto": 50 }
  const [covers, setCovers] = useState<Record<string, number>>({});
  const [cheeseIds, setCheeseIds] = useState<string[]>(
    cheeses[0] ? [cheeses[0].id] : [],
  );
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [grab, setGrab] = useState<Grab | null>(null); // что сейчас в руке
  const [overPizza, setOverPizza] = useState(true); // рука над пиццей или мимо
  const [fallers, setFallers] = useState<Faller[]>([]); // проваливаются сквозь экран
  const [readyPrice, setReadyPrice] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const pizzaRef = useRef<HTMLDivElement>(null);
  const heldElRef = useRef<HTMLDivElement>(null);
  const nextUid = useRef(1);

  // ===== Физика живёт в ref: 60 раз в секунду меняем числа, а не состояние React =====
  const bodies = useRef(new Map<number, Body>()); // кусочки на пицце
  const pieceEls = useRef(new Map<number, HTMLElement>()); // их элементы на странице
  const held = useRef<Held | null>(null); // кусочек в руке
  const pointer = useRef({ x: 0, y: 0 }); // где курсор
  const wall = useRef(wallRadius("classic"));
  const reducedMotion = useRef(false);
  const falling = useRef(new Map<number, { f: Falling; el: HTMLElement | null }>());

  // ===== Соус: холст, на котором пользователь размазывает соус =====
  const sauceCanvases = useRef(new Map<string, HTMLCanvasElement>()); // у каждого соуса свой холст
  const brushRef = useRef<HTMLDivElement>(null); // кружок-кисть под курсором
  const painting = useRef<{ x: number; y: number } | null>(null); // где был прошлый мазок
  const lastCoverCheck = useRef(0);

  // Борт зависит от теста: у пышного он шире, и кусочки сами отъедут от края
  useEffect(() => {
    wall.current = wallRadius(doughId);
  }, [doughId]);

  // Главный цикл: каждый кадр двигаем кусочки и рисуем их
  useEffect(() => {
    reducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000); // если вкладка «спала», не прыгаем
      last = now;

      const h = held.current;
      const el = heldElRef.current;
      if (h && el) {
        if (reducedMotion.current) {
          // Пользователь просил меньше анимации: кусочек просто висит под курсором
          h.px = h.cx = pointer.current.x;
          h.py = pointer.current.y;
          h.cy = h.py + h.len;
        } else {
          swing(h, pointer.current.x, pointer.current.y, dt);
        }
        el.style.transform = `translate(${h.cx}px, ${h.cy}px) translate(-50%, -50%) rotate(${h.angle}deg) scale(${HELD_SCALE})`;
      }

      // Кусочки, брошенные мимо пиццы: уменьшаются, тают и исчезают
      for (const [id, item] of falling.current) {
        const { scale, opacity, done } = fall(item.f, dt);
        if (item.el) {
          item.el.style.transform = `translate(${item.f.x}px, ${item.f.y}px) translate(-50%, -50%) rotate(${item.f.angle}deg) scale(${scale})`;
          item.el.style.opacity = String(opacity);
        }
        if (done) {
          falling.current.delete(id);
          setFallers((prev) => prev.filter((x) => x.id !== id));
        }
      }

      const list = [...bodies.current.values()];
      if (list.length) {
        step(list, dt, wall.current);
        for (const b of list) {
          const pieceEl = pieceEls.current.get(b.uid);
          if (pieceEl) placeOnPizza(pieceEl, b);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  // Пока кусочек в руке, курсор везде — «сжатая рука»
  useEffect(() => {
    if (!grab) return;
    document.documentElement.classList.add("pb-grabbing");
    return () => document.documentElement.classList.remove("pb-grabbing");
  }, [grab]);

  // Привязка элемента кусочка к его телу в физике
  const bindPiece = useCallback((uid: number, el: HTMLElement | null) => {
    if (!el) return;
    pieceEls.current.set(uid, el);
    const b = bodies.current.get(uid);
    if (b) placeOnPizza(el, b);
    return () => {
      pieceEls.current.delete(uid);
    };
  }, []);

  const ctxOf = (id: string) =>
    sauceCanvases.current.get(id)?.getContext("2d", { willReadFrequently: true }) ?? null;
  const sauceColor = (id: string) => SAUCE_COLORS[id] ?? DEFAULT_SAUCE;
  // Холсты всех соусов, кроме выбранного: с них соус под кистью стирается
  const otherCtxs = (id: string | null) =>
    sauces.flatMap((s) => (s.id === id ? [] : [ctxOf(s.id)].filter((c): c is CanvasRenderingContext2D => !!c)));

  // Сколько процентов пиццы покрывает каждый соус. Радиус места под соус зависит от теста.
  function measureSauces(dough = doughId) {
    const radius = 50 - crustPercent(dough) - 1.2;
    const next: Record<string, number> = {};
    for (const s of sauces) {
      const ctx = ctxOf(s.id);
      const c = ctx ? sauceCoverage(ctx, radius) : 0;
      if (c > 0) next[s.id] = c;
    }
    setCovers(next);
  }

  // Выбрали соус (или ластик). Уже размазанные соусы остаются на месте.
  function chooseSauce(id: string | null) {
    setSauceId(id);
  }

  // Выбрали другое тесто — у борта другая ширина, поэтому пересчитываем покрытие
  function chooseDough(id: string) {
    setDoughId(id);
    setReadyPrice(null);
    measureSauces(id);
  }

  function clearAllSauce() {
    for (const s of sauces) {
      const ctx = ctxOf(s.id);
      if (ctx) clearSauce(ctx);
    }
    setCovers({});
    setReadyPrice(null);
  }

  // Точка экрана → проценты от пиццы
  function toPizza(clientX: number, clientY: number) {
    const rect = pizzaRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { x: ((clientX - rect.left) / rect.width) * 100, y: ((clientY - rect.top) / rect.height) * 100 };
  }

  // Кисть-кружок следует за курсором над пиццей
  function moveBrush(clientX: number, clientY: number) {
    const el = brushRef.current;
    const p = toPizza(clientX, clientY);
    if (!el || !p) return;
    el.style.left = `${p.x}%`;
    el.style.top = `${p.y}%`;
    el.style.opacity = "1";
  }

  // Нажали на пиццу (не на кусочек) — начинаем размазывать соус
  function startPaint(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || held.current) return;
    if ((e.target as HTMLElement).closest(".pb-piece")) return; // кусочки берутся руками
    const p = toPizza(e.clientX, e.clientY);
    if (!p) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId); // ведём мазок, даже если курсор вышел за пиццу
    painting.current = p;
    sauceStroke(sauceId ? ctxOf(sauceId) : null, otherCtxs(sauceId), sauceColor(sauceId ?? ""), p, p);
    setReadyPrice(null);
  }

  function paintMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!held.current) moveBrush(e.clientX, e.clientY);
    const from = painting.current;
    const to = toPizza(e.clientX, e.clientY);
    if (!from || !to) return;
    sauceStroke(sauceId ? ctxOf(sauceId) : null, otherCtxs(sauceId), sauceColor(sauceId ?? ""), from, to);
    painting.current = to;
    // Покрытие пересчитываем не чаще раза в 150 мс — это не бесплатно
    if (e.timeStamp - lastCoverCheck.current > 150) {
      lastCoverCheck.current = e.timeStamp;
      measureSauces();
    }
  }

  function endPaint() {
    if (!painting.current) return;
    painting.current = null;
    measureSauces();
  }

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of pieces) m[p.ingredientId] = (m[p.ingredientId] ?? 0) + 1;
    return m;
  }, [pieces]);

  // Соус идёт в заказ, только если его правда размазали (хотя бы 5% пиццы)
  const usedSauceIds = useMemo(
    () => ingredients.filter((i) => i.type === "sauce" && (covers[i.id] ?? 0) >= 5).map((i) => i.id),
    [ingredients, covers],
  );
  const totalCover = Object.values(covers).reduce((a, b) => a + b, 0);

  const recipe: PizzaRecipe = useMemo(
    () => ({
      doughId,
      size,
      sauceIds: usedSauceIds,
      cheeseIds,
      toppings: Object.entries(counts).map(([ingredientId, count]) => ({
        ingredientId,
        count,
      })),
    }),
    [doughId, size, usedSauceIds, cheeseIds, counts],
  );

  const price = calcPrice(recipe, ingredients);
  const score = scoreRecipe(recipe);
  const dough = doughs.find((d) => d.id === doughId);
  const sauce = sauceId ? byId.get(sauceId) : undefined;

  // Подсказки про соус к оценке рецепта
  const sauceNotes =
    totalCover < 5
      ? sauce
        ? [`Размажьте ${sauce.name.toLowerCase()} по пицце — проведите по ней курсором`]
        : []
      : totalCover < 60
        ? [`Соус покрывает только ${totalCover}% пиццы — размажьте ровнее`]
        : [];

  const summary = [
    dough?.name,
    `${size} см`,
    ...usedSauceIds.map((id) => `${byId.get(id)?.name} (${covers[id]}%)`),
    ...cheeseIds.map((id) => byId.get(id)?.name),
    ...recipe.toppings.map(
      (t) => `${byId.get(t.ingredientId)?.name} ×${t.count}`,
    ),
  ].filter(Boolean);

  function isFull(id: string) {
    return (
      (counts[id] ?? 0) >= MAX_PER_INGREDIENT ||
      pieces.length >= MAX_TOTAL_PIECES
    );
  }

  // Положить кусочек на пиццу: создаём тело в физике и строчку в составе
  function putOnPizza(uid: number, ingredientId: string, b: Omit<Body, "uid" | "r">) {
    bodies.current.set(uid, { uid, r: PIECE_RADIUS, ...b });
    setPieces((prev) => (prev.some((p) => p.uid === uid) ? prev : [...prev, { uid, ingredientId }]));
    setReadyPrice(null);
  }

  function removePiece(uid: number) {
    bodies.current.delete(uid);
    setPieces((prev) => prev.filter((p) => p.uid !== uid));
    setReadyPrice(null);
  }

  // Добавить один кусочек без перетаскивания (нажатие или клавиатура):
  // он «падает» на свободное место, чуть-чуть скользнув и крутанувшись
  function addPiece(id: string) {
    const ingredient = byId.get(id);
    if (!ingredient || !ingredient.isAvailable || isFull(id)) return;
    const uid = nextUid.current++;
    const spot = freeSpot([...bodies.current.values()], uid, wall.current);
    const dir = ((uid * 137) % 360) * (Math.PI / 180);
    putOnPizza(uid, id, {
      ...spot,
      vx: Math.cos(dir) * 25,
      vy: Math.sin(dir) * 25,
      angle: (uid * 53) % 360,
      spin: uid % 2 ? 240 : -240,
    });
  }

  function removeOne(id: string) {
    const last = [...pieces].reverse().find((p) => p.ingredientId === id);
    if (last) removePiece(last.uid);
  }

  // Встряхнуть пиццу: каждому кусочку случайный толчок
  function shake() {
    for (const b of bodies.current.values()) {
      const a = Math.random() * Math.PI * 2;
      const power = 60 + Math.random() * 90;
      b.vx += Math.cos(a) * power;
      b.vy += Math.sin(a) * power;
      b.spin += (Math.random() - 0.5) * 900;
    }
  }

  function toggleCheese(id: string) {
    setCheeseIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id],
    );
    setReadyPrice(null);
  }

  // Размер кусочка в пикселях: 7.5% от ширины пиццы
  function rectSize() {
    return (pizzaRef.current?.getBoundingClientRect().width ?? 400) * PIECE_SCALE;
  }

  // Находится ли точка экрана над пиццей
  function isOverPizza(x: number, y: number) {
    const rect = pizzaRef.current?.getBoundingClientRect();
    if (!rect) return false;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return Math.hypot(x - cx, y - cy) <= rect.width / 2;
  }

  // ===== Взять кусочек в руку: из списка ингредиентов или с самой пиццы =====
  function startGrab(
    e: ReactPointerEvent<HTMLElement>,
    ingredientId: string,
    fromPizzaUid?: number,
  ) {
    if (e.button !== 0 || held.current) return;
    const fromPizza = fromPizzaUid !== undefined;
    if (!fromPizza) {
      const ingredient = byId.get(ingredientId);
      if (!ingredient?.isAvailable || isFull(ingredientId)) return;
    }
    e.preventDefault(); // чтобы не выделялся текст

    const rect = pizzaRef.current?.getBoundingClientRect();
    const sizePx = (rect?.width ?? 400) * PIECE_SCALE;
    const uid = fromPizzaUid ?? nextUid.current++;
    const startX = e.clientX;
    const startY = e.clientY;
    const startTime = e.timeStamp;
    let moved = false;

    // Кусочек с пиццы поднимаем с его текущим поворотом и вращением
    const body = fromPizza ? bodies.current.get(uid) : undefined;
    if (fromPizza) bodies.current.delete(uid);
    pointer.current = { x: startX, y: startY };
    const len = ((sizePx * HELD_SCALE) / 2) * GRIP; // длина «ниточки» в пикселях
    held.current = grabPiece(startX, startY, len, body?.angle ?? 0);
    setGrab({ uid, ingredientId, fromPizza, sizePx, x: startX, y: startY + len, angle: body?.angle ?? 0 });
    setOverPizza(isOverPizza(startX, startY));

    const onMove = (ev: PointerEvent) => {
      pointer.current = { x: ev.clientX, y: ev.clientY };
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > TAP_MOVE) moved = true;
      const h = held.current;
      setOverPizza(h ? isOverPizza(h.cx, h.cy) : isOverPizza(ev.clientX, ev.clientY));
    };

    const finish = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      const h = held.current;
      held.current = null;
      setGrab(null);
      setOverPizza(true);
      if (!h) return;

      const isTap = !moved && ev.timeStamp - startTime < TAP_TIME;
      if (isTap) {
        // Просто нажали: на ингредиент — добавить кусочек, на кусочек — убрать его
        if (fromPizza) removePiece(uid);
        else addPiece(ingredientId);
        return;
      }

      const pizzaRect = pizzaRef.current?.getBoundingClientRect();
      if (ev.type === "pointercancel" || !pizzaRect || !isOverPizza(h.cx, h.cy)) {
        // Бросили мимо пиццы: кусочек проваливается сквозь экран и исчезает.
        // Если он был на пицце — убираем его из состава.
        if (fromPizza) removePiece(uid);
        const [vx, vy] = clampSpeed(h.vx, h.vy, 1500);
        const start: Falling = { x: h.cx, y: h.cy, vx, vy, angle: h.angle, spin: h.spin, t: 0 };
        falling.current.set(uid, { f: { ...start }, el: null });
        setFallers((prev) => [...prev, { id: uid, ingredientId, sizePx: rectSize(), start }]);
        return;
      }

      // Отпустили над пиццей: переводим пиксели в проценты, скорость сохраняем — бросок!
      const k = 100 / pizzaRect.width;
      const [vx, vy] = clampSpeed(h.vx * k, h.vy * k);
      putOnPizza(uid, ingredientId, {
        x: (h.cx - pizzaRect.left) * k,
        y: (h.cy - pizzaRect.top) * k,
        vx,
        vy,
        angle: h.angle,
        spin: h.spin,
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }

  function handleKey(e: KeyboardEvent<HTMLElement>, action: () => void) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      action();
    }
  }

  function renderTopping(i: Ingredient) {
    const count = counts[i.id] ?? 0;
    const disabled = !i.isAvailable || isFull(i.id);
    return (
      <div key={i.id} className={`pb-ing ${count > 0 ? "pb-ing-on" : ""}`}>
        <div
          className="pb-ing-main"
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled}
          title="Перетащите на пиццу или нажмите"
          onPointerDown={(e) => startGrab(e, i.id)}
          onKeyDown={(e) => handleKey(e, () => addPiece(i.id))}
        >
          <span className="pb-ing-icon">
            <PieceFace ingredient={i} />
          </span>
          <span className="pb-ing-text">
            <strong>{i.name}</strong>
            <small>
              {i.isAvailable
                ? `${formatPrice(i.price)} за порцию`
                : "Нет в наличии"}
            </small>
          </span>
        </div>
        {count > 0 && (
          <div className="pb-ing-count">
            <button
              type="button"
              aria-label={`Убрать: ${i.name}`}
              onClick={() => removeOne(i.id)}
            >
              −
            </button>
            <span>{count}</span>
          </div>
        )}
      </div>
    );
  }

  const grabbed = grab ? byId.get(grab.ingredientId) : undefined;

  return (
    <div className="pb-layout">
      {/* ===== Слева: тесто, размер, соус ===== */}
      <aside className="card pb-panel">
        <h3>Тесто</h3>
        <div className="pb-options">
          {doughs.map((d) => (
            <button
              key={d.id}
              type="button"
              className="pb-option"
              aria-pressed={doughId === d.id}
              onClick={() => chooseDough(d.id)}
            >
              <strong>{d.name}</strong>
              <small>
                {d.hint}
                {d.extra > 0 ? ` · +${formatPrice(d.extra)}` : ""}
              </small>
            </button>
          ))}
        </div>

        <h3>Размер</h3>
        <div className="pb-sizes">
          {sizes.map((s) => (
            <button
              key={s.value}
              type="button"
              className="pb-option"
              aria-pressed={size === s.value}
              onClick={() => {
                setSize(s.value);
                setReadyPrice(null);
              }}
            >
              <strong>{s.value} см</strong>
              <small>{formatPrice(s.price)}</small>
            </button>
          ))}
        </div>

        <h3>Соус</h3>
        <p className="small muted">
          Выберите соус и размажьте его курсором. Можно несколько: новый соус вытесняет старый, так
          получаются пиццы «половинками».
        </p>
        <div className="pb-sauces">
          {sauces.map((s) => (
            <button
              key={s.id}
              type="button"
              className="pb-option pb-sauce-btn"
              aria-pressed={sauceId === s.id}
              disabled={!s.isAvailable}
              onClick={() => chooseSauce(s.id)}
            >
              <span className="pb-swatch" style={{ background: sauceColor(s.id) }} aria-hidden="true" />
              <span className="pb-ing-text">
                <strong>{s.name}</strong>
                <small>
                  {!s.isAvailable
                    ? "Нет в наличии"
                    : covers[s.id]
                      ? `${covers[s.id]}% пиццы`
                      : s.price > 0
                        ? `+${formatPrice(s.price)}`
                        : "Бесплатно"}
                </small>
              </span>
            </button>
          ))}
          <button
            type="button"
            className="pb-option pb-sauce-btn"
            aria-pressed={sauceId === null}
            onClick={() => chooseSauce(null)}
          >
            <span className="pb-swatch pb-swatch-eraser" aria-hidden="true" />
            <span className="pb-ing-text">
              <strong>Ластик</strong>
              <small>Стирает соус кистью</small>
            </span>
          </button>
        </div>
        <div className="pb-sauce-tools">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!sauceId}
            onClick={() => {
              const ctx = sauceId ? ctxOf(sauceId) : null;
              if (!ctx || !sauceId) return;
              fillSauce(ctx, otherCtxs(sauceId), sauceColor(sauceId));
              measureSauces();
              setReadyPrice(null);
            }}
          >
            Залить всю пиццу
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={totalCover === 0}
            onClick={clearAllSauce}
          >
            Стереть всё
          </button>
        </div>
      </aside>

      {/* ===== Посередине: пицца ===== */}
      <section className="pb-center" aria-label="Ваша пицца">
        <div
          className={[
            "pb-board",
            grab ? "pb-board-active" : "",
            grab?.fromPizza && !overPizza ? "pb-board-trash" : "",
          ].join(" ")}
        >
          <div
            ref={pizzaRef}
            className="pb-pizza pb-pizza-paint"
            data-dough={doughId}
            style={{ width: `${(size / 35) * 92}%` }}
            onPointerDown={startPaint}
            onPointerMove={paintMove}
            onPointerUp={endPaint}
            onPointerCancel={endPaint}
            onPointerLeave={() => {
              if (brushRef.current) brushRef.current.style.opacity = "0";
            }}
          >
            <div className="pb-crust" />
            <div className="pb-base" />
            {/* Соусы, которые размазал сам пользователь: у каждого свой холст */}
            {sauces.map((s) => (
              <canvas
                key={s.id}
                ref={(el) => {
                  if (el) sauceCanvases.current.set(s.id, el);
                  else sauceCanvases.current.delete(s.id);
                }}
                className="pb-sauce-canvas"
                width={SAUCE_CANVAS}
                height={SAUCE_CANVAS}
                aria-hidden="true"
              />
            ))}
            {cheeseIds.map((id) => (
              <div
                key={id}
                className="pb-cheese"
                style={{ background: CHEESE_BG[id] ?? DEFAULT_CHEESE }}
              />
            ))}
            {!grab && (
              <div
                ref={brushRef}
                className={`pb-brush${sauce ? "" : " pb-brush-eraser"}`}
                style={{
                  width: `${BRUSH * 2}%`,
                  borderColor: sauce ? sauceColor(sauce.id) : undefined,
                }}
                aria-hidden="true"
              />
            )}
            {sauce && totalCover < 5 && pieces.length === 0 && !grab && (
              <p className="pb-paint-hint">Проведите по пицце, чтобы размазать соус</p>
            )}
            <div className="pb-pieces">
              {pieces.map((p) => {
                const ingredient = byId.get(p.ingredientId);
                // Кусочек, который сейчас в руке, на пицце не рисуем
                if (!ingredient || grab?.uid === p.uid) return null;
                return (
                  <button
                    key={p.uid}
                    ref={(el) => bindPiece(p.uid, el)}
                    type="button"
                    className="pb-piece"
                    aria-label={`Убрать: ${ingredient.name}`}
                    title="Перетащите или бросьте. Нажмите, чтобы убрать"
                    onPointerDown={(e) => startGrab(e, p.ingredientId, p.uid)}
                    onKeyDown={(e) => {
                      if (e.key === "Delete" || e.key === "Backspace") removePiece(p.uid);
                      else handleKey(e, () => removePiece(p.uid));
                    }}
                  >
                    <PieceFace ingredient={ingredient} />
                  </button>
                );
              })}
            </div>
          </div>
          {grab?.fromPizza && !overPizza && (
            <p className="pb-trash-hint">Отпустите — кусочек провалится и исчезнет</p>
          )}
        </div>

        {/* Кусочки, брошенные мимо пиццы: проваливаются сквозь экран */}
        {fallers.map((f) => {
          const ingredient = byId.get(f.ingredientId);
          if (!ingredient) return null;
          return (
            <div
              key={f.id}
              ref={(el) => {
                const item = falling.current.get(f.id);
                if (item) item.el = el;
              }}
              className="pb-held pb-falling"
              style={{
                fontSize: f.sizePx,
                transform: `translate(${f.start.x}px, ${f.start.y}px) translate(-50%, -50%) rotate(${f.start.angle}deg) scale(${HELD_SCALE})`,
              }}
              aria-hidden="true"
            >
              <PieceFace ingredient={ingredient} />
            </div>
          );
        })}

        {/* Кусочек в руке: висит под курсором на «ниточке» */}
        {grab && grabbed && (
          <div
            ref={heldElRef}
            className="pb-held"
            style={{
              fontSize: grab.sizePx,
              transform: `translate(${grab.x}px, ${grab.y}px) translate(-50%, -50%) rotate(${grab.angle}deg) scale(${HELD_SCALE})`,
            }}
            aria-hidden="true"
          >
            <PieceFace ingredient={grabbed} />
          </div>
        )}

        <div className="card pb-summary">
          <div className="row-between">
            <div>
              <div
                className="pb-stars"
                role="img"
                aria-label={`Оценка: ${score.stars} из 5`}
              >
                {"★".repeat(score.stars)}
                <span>{"★".repeat(5 - score.stars)}</span>
              </div>
              <strong>{score.title}</strong>{" "}
              <span className="muted small">· {score.points} баллов</span>
            </div>
            <div className="price pb-price">{formatPrice(price)}</div>
          </div>

          <p className="small muted">{summary.join(" · ")}</p>

          {score.notes.length + sauceNotes.length > 0 && (
            <ul className="pb-notes small">
              {[...sauceNotes, ...score.notes].map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}

          <div className="row">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={pieces.length === 0}
              onClick={() => {
                bodies.current.clear();
                setPieces([]);
                setReadyPrice(null);
              }}
            >
              Очистить начинку
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={pieces.length === 0}
              onClick={shake}
            >
              Встряхнуть
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                pending ||
                (cheeseIds.length === 0 && usedSauceIds.length === 0 && pieces.length === 0)
              }
              onClick={() =>
                startTransition(async () => {
                  const res = await addCustomPizza(recipe);
                  setFailed(!res.ok);
                  setReadyPrice(res.ok ? (res.price ?? price) : null);
                })
              }
            >
              В корзину · {formatPrice(price)}
            </button>
          </div>

          {readyPrice !== null && (
            <p className="notice">
              Пицца на {formatPrice(readyPrice)} добавлена в корзину.{" "}
              <Link href="/cart" style={{ fontWeight: 700 }}>
                Перейти в корзину
              </Link>
            </p>
          )}
          {failed && (
            <p className="notice">
              Не удалось добавить пиццу: проверьте состав.
            </p>
          )}
        </div>
      </section>

      {/* ===== Справа: ингредиенты ===== */}
      <aside className="card pb-panel">
        <p className="small muted">
          Берите ингредиенты по одному кусочку: он повиснет под курсором, как
          на ниточке. Покрутите курсором — кусочек закружится вокруг него, а
          если отпустить на лету, проскользит по пицце. Порция — {PORTION_SIZE}{" "}
          кусочков. Чтобы убрать кусочек, бросьте его мимо пиццы — он
          провалится сквозь экран — или просто нажмите на него.
        </p>

        <h3>Сыр</h3>
        <div className="pb-ing-list">
          {cheeses.map((c) => (
            <button
              key={c.id}
              type="button"
              className="pb-option pb-option-row"
              aria-pressed={cheeseIds.includes(c.id)}
              disabled={!c.isAvailable}
              onClick={() => toggleCheese(c.id)}
            >
              <span className="pb-ing-icon">{c.emoji}</span>
              <span className="pb-ing-text">
                <strong>{c.name}</strong>
                <small>
                  {c.isAvailable ? formatPrice(c.price) : "Нет в наличии"}
                </small>
              </span>
            </button>
          ))}
        </div>

        <h3>Мясо</h3>
        <div className="pb-ing-list">{meats.map(renderTopping)}</div>

        <h3>Овощи</h3>
        <div className="pb-ing-list">{veggies.map(renderTopping)}</div>
      </aside>
    </div>
  );
}

// Рисунки ингредиентов для конструктора пиццы (SVG вместо эмодзи).
//
// Каждый рисунок — квадрат 100×100 с центром в (0, 0). Размер задаёт font-size родителя:
// рисунок занимает чуть больше 1em. seed — номер кусочка: от него зависят мелкие различия
// (пятнышки жира, форма, цвет перца), чтобы кусочки не выглядели одинаковыми копиями.
// Градиенты описаны один раз в <IngredientDefs />, а кусочки ссылаются на них по id.

import { memo, type ReactNode } from "react";
import type { Ingredient } from "@/lib/types";

// Простой генератор «случайных» чисел от seed: одинаковый seed — одинаковый кусочек
function rand(seed: number) {
  let s = (seed * 9301 + 49297) % 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

// Неровный круг: точки по кругу с небольшим разбросом радиуса — для курицы и ветчины
function blob(r: () => number, radius: number, wobble: number, points = 9): string {
  const pts = Array.from({ length: points }, (_, i) => {
    const a = (i / points) * Math.PI * 2;
    const d = radius * (1 - wobble / 2 + r() * wobble);
    return [Math.cos(a) * d, Math.sin(a) * d];
  });
  // Сглаживаем углы: между соседними точками — кривые Безье через середины отрезков
  const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let d = `M ${mid(pts[points - 1], pts[0]).join(" ")}`;
  for (let i = 0; i < points; i++) {
    const p = pts[i];
    const m = mid(p, pts[(i + 1) % points]);
    d += ` Q ${p[0].toFixed(1)} ${p[1].toFixed(1)} ${m[0].toFixed(1)} ${m[1].toFixed(1)}`;
  }
  return d + " Z";
}

function Pepperoni({ seed }: { seed: number }) {
  const r = rand(seed);
  // Пятнышки жира — у каждого кусочка свои
  const specks = Array.from({ length: 7 }, () => {
    const a = r() * Math.PI * 2;
    const d = r() * 30;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, rx: 2 + r() * 3, ry: 1.5 + r() * 2.5, rot: r() * 180 };
  });
  return (
    <>
      <circle r="44" fill="url(#ia-pep)" />
      <circle r="42" fill="none" stroke="#7d1b10" strokeWidth="4" opacity="0.8" />
      {specks.map((s, i) => (
        <ellipse key={i} cx={s.x} cy={s.y} rx={s.rx} ry={s.ry} fill="#f4b4a0" opacity="0.75" transform={`rotate(${s.rot} ${s.x} ${s.y})`} />
      ))}
      {/* блик: ломтик чуть выгнулся в печи */}
      <path d="M -28 -22 A 34 34 0 0 1 10 -34" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.28" />
    </>
  );
}

function Ham({ seed }: { seed: number }) {
  const r = rand(seed);
  const w = 34 + r() * 10;
  const h = 26 + r() * 10;
  return (
    <g transform={`rotate(${r() * 30 - 15})`}>
      <rect x={-w} y={-h} width={w * 2} height={h * 2} rx="9" fill="url(#ia-ham)" />
      {/* светлая полоска жира по краю */}
      <rect x={-w} y={-h} width={w * 2} height="9" rx="6" fill="#fde3df" opacity="0.9" />
      <path d={`M ${-w + 10} ${-h + 22} q ${w * 0.6} 8 ${w * 1.3} -2`} stroke="#f6c3c4" strokeWidth="3" fill="none" opacity="0.8" />
      <path d={`M ${-w + 14} ${h - 14} q ${w * 0.5} -6 ${w * 1.2} 3`} stroke="#d9707c" strokeWidth="2.5" fill="none" opacity="0.6" />
    </g>
  );
}

function Chicken({ seed }: { seed: number }) {
  const r = rand(seed);
  return (
    <g transform={`rotate(${r() * 360})`}>
      <path d={blob(r, 38, 0.35)} fill="url(#ia-chicken)" stroke="#a9682a" strokeWidth="2.5" />
      {/* следы гриля */}
      <path d="M -26 -8 L 14 -30 M -18 14 L 28 -10 M -6 32 L 32 12" stroke="#6b3a14" strokeWidth="5" strokeLinecap="round" opacity="0.55" />
      <path d="M -24 4 q 20 -6 40 2" stroke="#fbe3b6" strokeWidth="2" fill="none" opacity="0.7" />
    </g>
  );
}

function Mushroom({ seed }: { seed: number }) {
  const r = rand(seed);
  const s = 0.9 + r() * 0.15;
  return (
    <g transform={`scale(${s})`}>
      {/* шампиньон в разрезе: шляпка и ножка */}
      <path d="M -42 4 C -42 -34 42 -34 42 4 C 30 10 18 8 12 8 L 14 38 C 6 44 -6 44 -14 38 L -12 8 C -18 8 -30 10 -42 4 Z" fill="url(#ia-mush)" />
      <path d="M -42 4 C -42 -34 42 -34 42 4" stroke="#8a5a36" strokeWidth="6" fill="none" strokeLinecap="round" />
      {/* пластинки под шляпкой */}
      <path d="M -30 4 L -14 -6 M -16 6 L -6 -8 M 16 6 L 6 -8 M 30 4 L 14 -6" stroke="#cdb48d" strokeWidth="2" opacity="0.8" />
    </g>
  );
}

function Onion({ seed }: { seed: number }) {
  const r = rand(seed);
  const start = r() * 360;
  const sweep = 200 + r() * 120; // кольцо лука обычно не целое
  const arc = (radius: number) => {
    const a1 = (start * Math.PI) / 180;
    const a2 = ((start + sweep) * Math.PI) / 180;
    const large = sweep > 180 ? 1 : 0;
    return `M ${Math.cos(a1) * radius} ${Math.sin(a1) * radius} A ${radius} ${radius} 0 ${large} 1 ${Math.cos(a2) * radius} ${Math.sin(a2) * radius}`;
  };
  return (
    <>
      <path d={arc(36)} stroke="#7f2f73" strokeWidth="13" fill="none" strokeLinecap="round" />
      <path d={arc(36)} stroke="#e7c2dc" strokeWidth="5" fill="none" strokeLinecap="round" transform="scale(0.92)" />
      <path d={arc(20)} stroke="#93407f" strokeWidth="11" fill="none" strokeLinecap="round" />
      <path d={arc(20)} stroke="#f1d6e8" strokeWidth="4" fill="none" strokeLinecap="round" transform="scale(0.88)" />
    </>
  );
}

function Olive() {
  return (
    <>
      {/* кольцо оливки с дыркой посередине */}
      <ellipse rx="34" ry="30" fill="none" stroke="url(#ia-olive)" strokeWidth="18" />
      <ellipse rx="34" ry="30" fill="none" stroke="#000" strokeWidth="1.5" opacity="0.5" />
      <path d="M -26 -16 A 30 26 0 0 1 4 -30" stroke="#9aa0a6" strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.7" />
    </>
  );
}

const PEPPER_COLORS = [
  ["#3f9a3a", "#7cc96b"], // зелёный
  ["#d7261e", "#f26b5b"], // красный
  ["#f2b705", "#ffd95a"], // жёлтый
];

function Pepper({ seed }: { seed: number }) {
  const r = rand(seed);
  const [dark, light] = PEPPER_COLORS[seed % 3];
  const bend = 14 + r() * 16;
  return (
    <g transform={`rotate(${r() * 360})`}>
      {/* полоска перца: изогнутая и толстая */}
      <path d={`M -38 8 Q 0 ${-bend * 2} 38 8`} stroke={dark} strokeWidth="22" fill="none" strokeLinecap="round" />
      <path d={`M -33 3 Q 0 ${-bend * 2 - 6} 33 3`} stroke={light} strokeWidth="6" fill="none" strokeLinecap="round" opacity="0.85" />
    </g>
  );
}

function Pineapple({ seed }: { seed: number }) {
  const r = rand(seed);
  return (
    <g transform={`rotate(${r() * 360})`}>
      {/* кусочек ананаса — кусок кольца, клинышком */}
      <path d="M -34 26 L 0 -36 L 34 26 Q 0 38 -34 26 Z" fill="url(#ia-pine)" stroke="#d89a1a" strokeWidth="3" strokeLinejoin="round" />
      <path d="M 0 -28 L -10 22 M 0 -28 L 10 22 M 0 -28 L 0 26" stroke="#e8a92a" strokeWidth="2" opacity="0.7" />
      <path d="M -30 26 Q 0 36 30 26" stroke="#fff2b0" strokeWidth="3" fill="none" opacity="0.8" />
    </g>
  );
}

function Mozzarella() {
  return (
    <>
      <circle r="40" fill="url(#ia-mozz)" />
      <ellipse cx="-12" cy="-14" rx="12" ry="8" fill="#fff" opacity="0.8" />
    </>
  );
}

function Cheddar() {
  return (
    <>
      {/* клинышек сыра с дырками */}
      <path d="M -40 26 L 36 -30 L 40 26 Z" fill="url(#ia-cheddar)" stroke="#d68a12" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="16" cy="6" r="6" fill="#d68a12" opacity="0.55" />
      <circle cx="-8" cy="18" r="4" fill="#d68a12" opacity="0.55" />
      <circle cx="30" cy="-6" r="3" fill="#d68a12" opacity="0.55" />
    </>
  );
}

const ART: Record<string, (p: { seed: number }) => ReactNode> = {
  "i-pepperoni": Pepperoni,
  "i-ham": Ham,
  "i-chicken": Chicken,
  "i-mushrooms": Mushroom,
  "i-onion": Onion,
  "i-olives": Olive,
  "i-pepper": Pepper,
  "i-pineapple": Pineapple,
  "i-mozzarella": Mozzarella,
  "i-cheddar": Cheddar,
};

export default function IngredientArt({ ingredient, seed = 1 }: { ingredient: Ingredient; seed?: number }) {
  const Art = ART[ingredient.id];
  // Для ингредиента без рисунка (например, нового) показываем его эмодзи
  if (!Art) return <span aria-hidden="true">{ingredient.emoji}</span>;
  return (
    <svg className="ia" viewBox="-50 -50 100 100" aria-hidden="true">
      <Art seed={seed} />
    </svg>
  );
}

// Общие градиенты для всех рисунков. Кладётся на страницу один раз.
export function IngredientDefs() {
  return (
    <svg id="ia-defs" width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <radialGradient id="ia-pep" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#e8573a" />
          <stop offset="0.7" stopColor="#c23421" />
          <stop offset="1" stopColor="#8e2013" />
        </radialGradient>
        <linearGradient id="ia-ham" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f7b2b4" />
          <stop offset="1" stopColor="#e3818b" />
        </linearGradient>
        <radialGradient id="ia-chicken" cx="40%" cy="35%" r="75%">
          <stop offset="0" stopColor="#f6d39a" />
          <stop offset="0.7" stopColor="#e0a45a" />
          <stop offset="1" stopColor="#c27d32" />
        </radialGradient>
        <linearGradient id="ia-mush" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4ead6" />
          <stop offset="1" stopColor="#e2d2b2" />
        </linearGradient>
        <linearGradient id="ia-olive" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4a4f55" />
          <stop offset="1" stopColor="#15171a" />
        </linearGradient>
        <linearGradient id="ia-pine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe27a" />
          <stop offset="1" stopColor="#f6c22f" />
        </linearGradient>
        <radialGradient id="ia-mozz" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#ece4d2" />
        </radialGradient>
        <linearGradient id="ia-cheddar" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffc44d" />
          <stop offset="1" stopColor="#f29a1a" />
        </linearGradient>
      </defs>
    </svg>
  );
}

// Слой расплавленного сыра без размытия (размытие в Safari давало «мыло» и серый квадрат).
// Крупные неровные «лужицы» перекрываются и сливаются в один слой сыра, а между ними
// проглядывает соус. Сначала рисуем все лужицы цветом края чуть крупнее, потом поверх —
// сами лужицы: так край виден только снаружи, а внутри сыр сплошной. Глянец даёт градиент.
// Форма постоянная (seed зависит от сыра), поэтому сыр не «прыгает» при перерисовке.
const CHEESE_LOOK: Record<string, { light: string; mid: string; edge: string; seed: number; size: number; step: number }> = {
  "i-mozzarella": { light: "#fff6d6", mid: "#fbe3a2", edge: "#e8b95c", seed: 7, size: 10, step: 15 },
  "i-cheddar": { light: "#ffd27a", mid: "#f9ab37", edge: "#d9821a", seed: 13, size: 7.5, step: 16 },
};

function CheeseLayerImpl({ id }: { id: string }) {
  const look = CHEESE_LOOK[id] ?? CHEESE_LOOK["i-mozzarella"];
  const r = rand(look.seed);

  // Центры лужиц по сетке со сдвигом: ложатся по всей пицце, но не ровными рядами
  const spots: { x: number; y: number; size: number; rot: number; path: string }[] = [];
  for (let y = -42; y <= 42; y += look.step) {
    for (let x = -42; x <= 42; x += look.step) {
      const px = x + (r() - 0.5) * look.step + ((y / look.step) % 2 ? look.step / 2 : 0);
      const py = y + (r() - 0.5) * look.step;
      if (Math.hypot(px, py) > 40) continue;
      if (r() < 0.18) continue; // кое-где сыра нет — там виден соус
      spots.push({ x: px, y: py, size: look.size * (0.7 + r() * 0.6), rot: r() * 360, path: blob(r, 1, 0.7, 8) });
    }
  }
  // Румяные пятнышки (только у моцареллы — она подрумянивается в печи)
  const toast =
    id === "i-mozzarella"
      ? Array.from({ length: 12 }, () => {
          const a = r() * Math.PI * 2;
          const d = Math.sqrt(r()) * 36;
          return { x: Math.cos(a) * d, y: Math.sin(a) * d, size: 1.2 + r() * 1.6, path: blob(r, 1, 0.6, 6) };
        })
      : [];
  const gloss = `ia-gloss-${id}`;
  const place = (s: { x: number; y: number; size: number; rot?: number }, k = 1) =>
    `translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${(s.rot ?? 0).toFixed(0)}) scale(${(s.size * k).toFixed(2)})`;

  return (
    <svg className="pb-cheese-art" viewBox="-50 -50 100 100" aria-hidden="true">
      <defs>
        {/* глянец: светлее сверху-слева, как блик на расплавленном сыре */}
        <radialGradient id={gloss} cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor={look.light} />
          <stop offset="1" stopColor={look.mid} />
        </radialGradient>
      </defs>
      {spots.map((s, i) => (
        <path key={`e${i}`} d={s.path} transform={place(s, 1.08)} fill={look.edge} opacity={0.55} />
      ))}
      {spots.map((s, i) => (
        <path key={`f${i}`} d={s.path} transform={place(s)} fill={`url(#${gloss})`} />
      ))}
      {toast.map((t, i) => (
        <path key={`t${i}`} d={t.path} transform={place(t)} fill="#c27a2c" opacity={0.55} />
      ))}
    </svg>
  );
}

// memo: сыр перерисовывается только когда меняется сам сыр, а не при каждом движении мыши
export const CheeseLayer = memo(CheeseLayerImpl);

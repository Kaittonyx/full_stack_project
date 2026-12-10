// «Фотография» пиццы из конструктора для корзины и заказа.
// Собираем картинку на холсте слоями, как пицца лежит на странице:
// борт и тесто → размазанные соусы → сыр → кусочки начинки на своих местах.
// Работает только в браузере (нужны canvas и DOM).

const SIZE = 240; // размер картинки, px — в корзине она показывается маленькой

// SVG со страницы → картинка, которую можно нарисовать на холсте.
// Градиенты ингредиентов лежат в общем <svg id="ia-defs">, поэтому копируем их внутрь.
async function svgToImage(svg: SVGSVGElement): Promise<HTMLImageElement> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", "200");
  copy.setAttribute("height", "200");
  const defs = document.querySelector("#ia-defs defs");
  if (defs) copy.insertBefore(defs.cloneNode(true), copy.firstChild);
  const text = new XMLSerializer().serializeToString(copy);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  await img.decode();
  return img;
}

function circle(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  ctx.arc(SIZE / 2, SIZE / 2, r, 0, Math.PI * 2);
}

// pizza — элемент .pb-pizza, sauces — холсты соусов, crust — ширина борта в % от пиццы
export async function snapshotPizza(
  pizza: HTMLElement,
  sauces: HTMLCanvasElement[],
  crust: number,
): Promise<string | undefined> {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    const c = SIZE / 2;
    const pct = (p: number) => (p / 100) * SIZE;

    // 1. Борт
    const crustGrad = ctx.createRadialGradient(c * 0.7, c * 0.6, 0, c, c, c);
    crustGrad.addColorStop(0, "#f6d08a");
    crustGrad.addColorStop(0.6, "#e0a14f");
    crustGrad.addColorStop(1, "#a8652a");
    ctx.fillStyle = crustGrad;
    circle(ctx, c);
    ctx.fill();

    // 2. Тесто
    const baseGrad = ctx.createRadialGradient(c * 0.8, c * 0.7, 0, c, c, c);
    baseGrad.addColorStop(0, "#fbe2ae");
    baseGrad.addColorStop(1, "#e2b26b");
    ctx.fillStyle = baseGrad;
    circle(ctx, c - pct(crust));
    ctx.fill();

    // 3. Соусы — копируем холсты, обрезая по кругу без борта
    ctx.save();
    circle(ctx, c - pct(crust + 1.2));
    ctx.clip();
    ctx.globalAlpha = 0.93;
    for (const s of sauces) ctx.drawImage(s, 0, 0, SIZE, SIZE);
    ctx.restore();

    // 4. Сыр
    const inset = pct(crust + 2.4);
    for (const svg of pizza.querySelectorAll<SVGSVGElement>(".pb-cheese-art")) {
      ctx.drawImage(await svgToImage(svg), inset, inset, SIZE - inset * 2, SIZE - inset * 2);
    }

    // 5. Кусочки начинки: берём их место и поворот прямо со страницы
    const pieceSize = pct(9 * 1.15); // как на пицце: font-size 9% и рисунок 1.15em
    const pieces = [...pizza.querySelectorAll<HTMLElement>(".pb-piece")];
    const images = await Promise.all(
      pieces.map((p) => {
        const svg = p.querySelector<SVGSVGElement>("svg.ia");
        return svg ? svgToImage(svg) : null;
      }),
    );
    pieces.forEach((p, i) => {
      const img = images[i];
      if (!img) return;
      const x = pct(parseFloat(p.style.left) || 50);
      const y = pct(parseFloat(p.style.top) || 50);
      const angle = Number(/rotate\(([-\d.e]+)deg\)/.exec(p.style.transform)?.[1] ?? 0);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((angle * Math.PI) / 180);
      ctx.shadowColor = "rgba(0,0,0,0.3)";
      ctx.shadowBlur = 2;
      ctx.shadowOffsetY = 1;
      ctx.drawImage(img, -pieceSize / 2, -pieceSize / 2, pieceSize, pieceSize);
      ctx.restore();
    });

    // WebP маленький; если браузер его не умеет, получится PNG — тоже подходит
    return canvas.toDataURL("image/webp", 0.85);
  } catch {
    return undefined; // без картинки пицца всё равно добавится в корзину
  }
}

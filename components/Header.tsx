import Link from "next/link";
import NavIcon from "@/components/NavIcon";
import type { NavLink } from "@/lib/permissions";
import { getSession } from "@/lib/auth";
import { getCartCount } from "@/lib/cart";
import { roleHome, roleLabels } from "@/lib/permissions";
import ThemeToggle from "./ThemeToggle";
import { LogIn, LogOut, Pizza, ShoppingCart, UserPlus, UserRound } from "lucide-react";
import { logout } from "@/lib/auth-actions";
import { getLoyalty } from "@/lib/loyalty";
import TierBadge from "./TierBadge";

export default async function Header() {
  const { role, user } = await getSession();
  const isShopper = role === "guest" || role === "customer";
  const count = isShopper ? await getCartCount() : 0;
  // Уровень лояльности клиента — значок в шапке, ведёт на страницу программы
  const loyalty = role === "customer" && user ? await getLoyalty(user.id) : null;
  const links: NavLink[] = isShopper
? [
    { href: "/catalog", label: "Меню", icon: "menu" },
    { href: "/builder", label: "Конструктор", icon: "builder" },
    ...(role === "customer" ? [{ href: "/orders", label: "Мои заказы", icon: "orders" }] : []),
  ]
      : [
          { href: roleHome[role], label: "Мой кабинет", icon: "cabinet" },
          { href: "/catalog", label: "Витрина сайта", icon: "menu" },
      ];

  return (
    <header className="header">
      <div className="container header-inner">
          <Link href={isShopper ? "/" : roleHome[role]} className="logo">
              <Pizza size={27} strokeWidth={2.2} />
              LINK <span> Pizza</span>
          </Link>



        <nav className="nav" aria-label="Основная навигация">
{links.map((l) => (
  <Link key={l.href} href={l.href}>
    {l.icon && <NavIcon name={l.icon} />}
    {l.label}
  </Link>
))}
        </nav>

        <div className="header-actions">
          <ThemeToggle />

          {isShopper && (
            <Link href="/cart" className="cart-link">
                <ShoppingCart size={19} />
                Корзина
                <span className="cart-count">{count}</span>
            </Link>
          )}

          {loyalty && (
            <Link href="/loyalty" className="header-tier" title={`Мой уровень: ${loyalty.tier.name}`}>
              <TierBadge tier={loyalty.tier} size="icon" />
            </Link>
          )}

          {user ? (
            <Link href="/profile" className="user-chip" title={roleLabels[role]}>
              <span className="avatar">
                  <UserRound size={18} />
              </span>
              {user.name.split(" ")[0]}
            </Link>
          ) : null}
          {user ? (
            <form action={logout}>
              <button type="submit" className="icon-btn logout-btn" title="Выйти" aria-label="Выйти из аккаунта">
                <LogOut size={17} />
              </button>
            </form>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm">
                  <LogIn size={16} />
                Войти
              </Link>
              <Link href="/register" className="btn btn-primary btn-sm">
                  <UserPlus size={16} />
                Регистрация
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

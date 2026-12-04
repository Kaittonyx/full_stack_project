import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import "./globals.css";
import "./ui.css";
import Snow from "@/components/Snow";
import PageTracker from "@/components/PageTracker";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = {
title: { default: "LINK Pizza", template: "%s · LINK Pizza" },
  description: "Заказ пиццы с доставкой: меню, конструктор пиццы и кабинеты сотрудников.",
};

// Ставит тему до первой отрисовки, чтобы страница не мигала белым в тёмном режиме.
// Берёт сохранённый выбор, а если его нет, то системную тему.
const themeScript = `(function(){try{var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.setAttribute("data-theme",t)}catch(e){}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { user } = await getSession();
  return (
    <html lang="ru" suppressHydrationWarning data-scroll-behavior="smooth">
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
      <Snow />
      <PageTracker enabled={Boolean(user)} />
      <Header />
      <main>{children}</main>
      <Footer />
      </body>
    </html>
  );
}

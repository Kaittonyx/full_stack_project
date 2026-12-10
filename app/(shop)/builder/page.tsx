import type { Metadata } from "next";
import PizzaBuilder from "@/components/PizzaBuilder";
import { ingredients } from "@/lib/data";
import "./builder.css";

export const metadata: Metadata = {
  title: "Конструктор пиццы — LINK Pizza",
};

export default function BuilderPage() {
  return (
    <div className="container section">
      <div className="page-head">
        <h1>Конструктор пиццы</h1>
        <p className="muted">
          Соберите пиццу сами по шагам: основа, соус, сыр, начинка. Мы приготовим и привезём ровно то, что вы собрали.
        </p>
      </div>
      <PizzaBuilder ingredients={ingredients} />
    </div>
  );
}

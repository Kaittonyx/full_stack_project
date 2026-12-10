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
          Соберите пиццу своими руками: выберите тесто и соус, а начинку переносите на пиццу по одному кусочку.
          Кусочек висит под курсором и кружится, если покрутить курсором, а брошенный — скользит и отскакивает от борта. Мы приготовим и привезём ровно то, что вы собрали.
        </p>
      </div>
      <PizzaBuilder ingredients={ingredients} />
    </div>
  );
}

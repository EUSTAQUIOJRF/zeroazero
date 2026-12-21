import { describe, expect, it } from "vitest";
import { buildGroupCsv } from "../src/index";

const members = [{ id: "a", name: "Ana" }, { id: "b", name: "Beto; Jr" }];
const base = {
  baseCurrency: "BRL", members, categories: [{ id: "c1", name: "Mercado" }],
  expenses: [
    { description: 'Pão "quente"', spent_on: "2026-12-02", paid_by: "a", category_id: "c1", notes: "", amount_minor: 1001, amount_base_minor: 1001, currency: "BRL",
      series_index: null, series_total: null, shares: [{ member_id: "a", share_base_minor: 501 }, { member_id: "b", share_base_minor: 500 }] },
    { description: "=1+1", spent_on: "2026-12-01", paid_by: "b", category_id: null, notes: "a\nb", amount_minor: 20000, amount_base_minor: 20000, currency: "BRL",
      series_index: 2, series_total: 3, recurring_id: "r1", shares: [{ member_id: "a", share_base_minor: 20000 }] },
  ],
  settlements: [{ settled_on: "2026-12-02", from_member: "b", to_member: "a", amount_base_minor: 500 }],
};

describe("CSV do grupo", () => {
  it("português: ponto e vírgula, vírgula decimal, ordem por data, aspas e fórmulas protegidas", () => {
    const lines = buildGroupCsv({ lang: "pt-BR", ...base }).split("\r\n");
    expect(lines[0]).toBe('Data;Tipo;Descrição;Categoria;Pago por;Valor;Moeda;Valor em BRL;Parcela;Recorrente;Observações;Parte de Ana;"Parte de Beto; Jr"');
    expect(lines[1]).toContain("2026-12-01;Despesa;'=1+1;;"); // fórmula neutralizada
    expect(lines[1]).toContain("200,00;BRL;200,00;2/3;Sim;");
    expect(lines[1]).toContain('"a\nb"'); // quebra de linha entre aspas
    expect(lines[2]).toBe('2026-12-02;Despesa;"Pão ""quente""";Mercado;Ana;10,01;BRL;10,01;;;;5,01;5,00');
    expect(lines[3]).toBe('2026-12-02;Acerto;"Beto; Jr → Ana";;"Beto; Jr";5,00;BRL;5,00;;;;;');
    expect(lines.at(-1)).toBe(""); // termina com quebra de linha
  });
  it("inglês: vírgula e ponto decimal", () => {
    const lines = buildGroupCsv({ lang: "en", ...base }).split("\r\n");
    expect((lines[0] ?? "").startsWith("Date,Type,Description,Category,Paid by,Amount,Currency,Amount in BRL,Installment,Recurring,Notes,Share of Ana")).toBe(true);
    expect(lines[2]).toBe('2026-12-02,Expense,"Pão ""quente""",Mercado,Ana,10.01,BRL,10.01,,,,5.01,5.00');
  });
  it("sem dados: só o cabeçalho", () => {
    expect(buildGroupCsv({ lang: "en", ...base, expenses: [], settlements: [] }).split("\r\n").length).toBe(2);
  });
});

import { recurringDate } from "../src/index";
describe("recurringDate", () => {
  it("segue as mesmas regras do servidor", () => {
    expect(recurringDate("2027-01-31", "monthly", 1)).toBe("2027-02-28");
    expect(recurringDate("2027-01-31", "monthly", 2)).toBe("2027-03-31");
    expect(recurringDate("2028-02-29", "yearly", 1)).toBe("2029-02-28");
    expect(recurringDate("2026-12-28", "weekly", 1)).toBe("2027-01-04");
    expect(recurringDate("2026-12-28", "weekly", 0)).toBe("2026-12-28");
  });
});

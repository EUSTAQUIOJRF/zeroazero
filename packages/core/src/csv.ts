import type { Minor } from "./money";

export type CsvLang = "pt-BR" | "en";
export type CsvMember = { id: string; name: string };
export type CsvExpense = {
  description: string; spent_on: string; paid_by: string; category_id: string | null; notes: string;
  amount_minor: Minor; amount_base_minor: Minor; currency: string;
  series_index: number | null; series_total: number | null; recurring_id?: string | null;
  shares: { member_id: string; share_base_minor: Minor }[];
};
export type CsvSettlement = { settled_on: string; from_member: string; to_member: string; amount_base_minor: Minor };

const L = {
  "pt-BR": {
    sep: ";", dec: ",", date: "Data", type: "Tipo", desc: "Descrição", cat: "Categoria", paid: "Pago por", amount: "Valor",
    currency: "Moeda", inBase: "Valor em", inst: "Parcela", rec: "Recorrente", notes: "Observações", part: "Parte de",
    expense: "Despesa", settle: "Acerto", yes: "Sim",
  },
  en: {
    sep: ",", dec: ".", date: "Date", type: "Type", desc: "Description", cat: "Category", paid: "Paid by", amount: "Amount",
    currency: "Currency", inBase: "Amount in", inst: "Installment", rec: "Recurring", notes: "Notes", part: "Share of",
    expense: "Expense", settle: "Settlement", yes: "Yes",
  },
} as const;

const money = (m: Minor, dec: string): string => ((m < 0 ? "-" : "") + (Math.abs(m) / 100).toFixed(2)).replace(".", dec);

/** Texto que começaria com = + - @ vira fórmula no Excel/Planilhas; o apóstrofo evita isso. */
const safe = (s: string): string => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

function cell(s: string, sep: string): string {
  return s.includes(sep) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * CSV do grupo, uma linha por despesa e por acerto, em ordem de data. Pensado para abrir direto no Excel/Planilhas:
 * português usa ";" e vírgula decimal; inglês usa "," e ponto. O app acrescenta o BOM UTF-8 ao salvar o arquivo.
 */
export function buildGroupCsv(input: {
  lang: CsvLang; baseCurrency: string; members: CsvMember[]; categories: { id: string; name: string }[];
  expenses: CsvExpense[]; settlements: CsvSettlement[];
}): string {
  const x = L[input.lang];
  const nameOf = (id: string) => input.members.find((m) => m.id === id)?.name ?? "?";
  const catOf = (id: string | null) => input.categories.find((c) => c.id === id)?.name ?? "";
  const rows: { date: string; cells: string[] }[] = [];

  for (const e of input.expenses) {
    const parts = input.members.map((m) => {
      const s = e.shares.find((q) => q.member_id === m.id);
      return s ? money(s.share_base_minor, x.dec) : "";
    });
    rows.push({
      date: e.spent_on,
      cells: [
        e.spent_on, x.expense, safe(e.description), safe(catOf(e.category_id)), safe(nameOf(e.paid_by)),
        money(e.amount_minor, x.dec), e.currency, money(e.amount_base_minor, x.dec),
        e.series_total ? `${e.series_index}/${e.series_total}` : "", e.recurring_id ? x.yes : "", safe(e.notes ?? ""), ...parts,
      ],
    });
  }
  for (const s of input.settlements) {
    rows.push({
      date: s.settled_on,
      cells: [
        s.settled_on, x.settle, safe(`${nameOf(s.from_member)} → ${nameOf(s.to_member)}`), "", safe(nameOf(s.from_member)),
        money(s.amount_base_minor, x.dec), input.baseCurrency, money(s.amount_base_minor, x.dec), "", "", "",
        ...input.members.map(() => ""),
      ],
    });
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)); // estável: despesas antes dos acertos do mesmo dia

  const header = [
    x.date, x.type, x.desc, x.cat, x.paid, x.amount, x.currency, `${x.inBase} ${input.baseCurrency}`, x.inst, x.rec, x.notes,
    ...input.members.map((m) => `${x.part} ${safe(m.name)}`),
  ];
  return [header, ...rows.map((r) => r.cells)].map((r) => r.map((c) => cell(c, x.sep)).join(x.sep)).join("\r\n") + "\r\n";
}

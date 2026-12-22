import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
CalendarClock,
CalendarDays,
ClipboardCheck,
Download,
FileSpreadsheet,
FileText,
FolderOpen,
GraduationCap,
List,
ListMusic,
Music4,
Palmtree,
PartyPopper,
Pencil,
Plus,
Printer,
RotateCcw,
Save,
Trash2,
TriangleAlert,
X,
} from "lucide-react";
import { api, type State } from "./api";
import {
  buildCalendarMonths,
  buildCalendarPdf,
  buildIcs,
  DEFAULT_ICS_SETTINGS,
  WEEKDAY_NAMES,
  type CalendarMonth,
  type IcsSettings,
} from "./calendarExport";

// Versão GitHub Pages: sem servidor; grade e cronogramas salvos ficam
// no aparelho (localStorage). Ver src/api.ts.
function SafeAreaTopScrim({ backgroundColor }: { backgroundColor: string }) {
  return (
    <div
      aria-hidden
      style={{
        backgroundColor,
        height: "env(safe-area-inset-top, 0px)",
      }}
    />
  );
}

type Lesson = State["lessons"][number];
type Config = State["schedules"][number]["config"];
type BreakItem = Config["breaks"][number];
type HolidayItem = Config["holidays"][number];
type RehearsalRule = NonNullable<Config["rehearsals"]>[number];
type GradeDraft = Array<{
  period: number;
  topic: string;
  subject: string;
  kind: "aula" | "avaliacao";
}>;

const WEEKDAYS = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];
const WEEKDAYS_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS",
  "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC",
  "SP", "SE", "TO",
];
const MONTHS_SHORT = [
  "jan", "fev", "mar", "abr", "mai", "jun",
  "jul", "ago", "set", "out", "nov", "dez",
];

function parseDate(value: string): Date {
  return new Date(`${value}T00:00:00`);
}
function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}
function fmtBR(value: string): string {
  const d = parseDate(value);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}
function weekdayName(value: string): string {
  return WEEKDAYS[parseDate(value).getDay()] ?? "";
}
function holidayKey(name: string, date: string): string {
  const normalized = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  return `${date}|${normalized}`;
}
function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

// Ensaio de dia fixo: a ordem dele no mês (1ª segunda-feira, 2ª terça-feira…,
// 5ª terça nos meses de 5 semanas) define o local no rodízio.
// occurrence 0 = toda semana naquele dia; -1 = último/última do mês
// (ex.: ensaio do GEM no último sábado — cai todo mês, tenha 4 ou 5
// sábados; antes ele virava 5º sábado e sumia nos meses de 4).
// Ensaio que não é do GEM acontece mesmo em férias/feriado: duringBreaks
// só é false na linha desmarcada (o do GEM para nas férias).
function ordinalLabel(weekday: number, occurrence: number): string {
  const feminine = weekday !== 0 && weekday !== 6;
  if (occurrence === -1) return feminine ? "Última" : "Último";
  return `${occurrence}${feminine ? "ª" : "º"}`;
}
function rehearsalRuleLabel(rule: RehearsalRule): string {
  if (rule.occurrence === 0) {
    const every = rule.weekday === 0 || rule.weekday === 6 ? "todo" : "toda";
    return `${every} ${WEEKDAYS[rule.weekday] ?? ""}`;
  }
  if (rule.occurrence === -1) {
    const last = rule.weekday === 0 || rule.weekday === 6 ? "último" : "última";
    return `${last} ${WEEKDAYS[rule.weekday] ?? ""} do mês`;
  }
  return `${ordinalLabel(rule.weekday, rule.occurrence)} ${WEEKDAYS[rule.weekday] ?? ""} do mês`;
}
function ruleHappensDuringBreaks(rule: RehearsalRule): boolean {
  return rule.duringBreaks !== false;
}
function rehearsalRulesOf(config: Config): RehearsalRule[] {
  if (config.rehearsals) return config.rehearsals;
  // Cronograma salvo antes dos ensaios fixos: vira "toda semana" no dia antigo.
  return config.rehearsalEnabled
    ? [{ id: "legado", weekday: config.rehearsalWeekday, occurrence: 0, place: "" }]
    : [];
}
function normalizeConfig(config: Config): Config {
  if (config.rehearsals) return config;
  return { ...config, rehearsals: rehearsalRulesOf(config) };
}
function rehearsalPhrase(config: Config): string {
  const rules = rehearsalRulesOf(config);
  if (!config.rehearsalEnabled || rules.length === 0) return "";
  if (rules.length === 1 && rules[0]?.occurrence === 0) {
    return `ensaio ${rehearsalRuleLabel(rules[0])}`;
  }
  const labels = rules.map((rule) =>
    rule.occurrence === 0
      ? rehearsalRuleLabel(rule)
      : rule.occurrence === -1
        ? `últ. ${WEEKDAYS_SHORT[rule.weekday] ?? ""}`
        : `${ordinalLabel(rule.weekday, rule.occurrence)} ${WEEKDAYS_SHORT[rule.weekday] ?? ""}`,
  );
  return `ensaios (${labels.join(", ")})`;
}

function exampleConfig(): Config {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Próximo sábado, pelo menos 3 dias à frente.
  let start = addDays(today, 3);
  while (start.getDay() !== 6) start = addDays(start, 1);
  const breakStart = addDays(start, 35);
  const breakEnd = addDays(start, 48);
  return {
    turma: "",
    city: "Itápolis",
    uf: "SP",
    mode: "1",
    startDate: toISODate(start),
    classWeekday: 6,
    rehearsalEnabled: true,
    rehearsalWeekday: 2,
    // Exemplo do rodízio: cada terça do mês num lugar, incluindo a 5ª terça
    // dos meses de 5 semanas. Troque pelos locais reais (ou apague/adicione
    // linhas, ex.: 1ª segunda, 2ª terça…). Ensaio acontece mesmo nas férias.
    rehearsals: [
      { id: uid(), weekday: 2, occurrence: 1, place: "Local A (exemplo)", startTime: "19:30", endTime: "21:00", duringBreaks: true },
      { id: uid(), weekday: 2, occurrence: 2, place: "Local B (exemplo)", startTime: "19:30", endTime: "21:00", duringBreaks: true },
      { id: uid(), weekday: 2, occurrence: 3, place: "Local C (exemplo)", startTime: "19:30", endTime: "21:00", duringBreaks: true },
      { id: uid(), weekday: 2, occurrence: 4, place: "Local D (exemplo)", startTime: "19:30", endTime: "21:00", duringBreaks: true },
      { id: uid(), weekday: 2, occurrence: 5, place: "Local E (exemplo)", startTime: "19:30", endTime: "21:00", duringBreaks: true },
    ],
    breaks: [
      {
        id: uid(),
        name: "Férias (exemplo)",
        start: toISODate(breakStart),
        end: toISODate(breakEnd),
      },
    ],
    holidays: [],
    overrides: [],
  };
}

type EventRow = {
  key: string;
  date: string;
  type: "aula" | "avaliacao" | "ensaio" | "ferias" | "feriado";
  title: string;
  detail: string;
  lessonKey?: string;
  period?: number;
  lessonNumber?: number;
  topic?: string;
  subject?: string;
  place?: string;
  startTime?: string;
  endTime?: string;
  adjusted?: boolean;
  warning?: string;
};

function buildSchedule(lessons: Lesson[], config: Config) {
  const selected =
    config.mode === "completo"
      ? lessons
      : lessons.filter((l) => l.period === Number(config.mode));

  const inBreak = (iso: string) =>
    config.breaks.some((b) => b.start <= iso && iso <= b.end);
  const isHoliday = (iso: string) => config.holidays.some((h) => h.date === iso);
  const isValidClassDay = (iso: string) => !inBreak(iso) && !isHoliday(iso);

  function nextClassDay(from: Date, inclusive: boolean): Date {
    let d = inclusive ? new Date(from) : addDays(from, 1);
    while (d.getDay() !== config.classWeekday) d = addDays(d, 1);
    while (!isValidClassDay(toISODate(d))) d = addDays(d, 7);
    return d;
  }

  const overrideMap = new Map(config.overrides.map((o) => [o.key, o.date]));
  const perPeriodCount = new Map<number, number>();
  const rows: EventRow[] = [];
  let cursor = nextClassDay(parseDate(config.startDate), true);
  let prev: Date | null = null;

  for (const lesson of selected) {
    const number = (perPeriodCount.get(lesson.period) ?? 0) + 1;
    perPeriodCount.set(lesson.period, number);
    const lessonKey = `${lesson.period}-${number}`;
    const override = overrideMap.get(lessonKey);
    let date: Date;
    let adjusted = false;
    let warning: string | undefined;
    if (override) {
      date = parseDate(override);
      adjusted = true;
      if (prev && date <= prev) {
        date = nextClassDay(prev, false);
        warning = "Data ajustada caía antes da aula anterior; foi empurrada para o próximo dia de aula válido.";
      } else if (inBreak(override)) {
        warning = "Data ajustada manualmente cai dentro de férias/pausa.";
      } else if (isHoliday(override)) {
        warning = "Data ajustada manualmente cai em feriado cadastrado.";
      }
    } else {
      date = cursor;
    }
    const iso = toISODate(date);
    rows.push({
      key: `aula-${lessonKey}`,
      date: iso,
      type: lesson.kind,
      title:
        config.mode === "completo"
          ? `${lesson.period}º período · Aula ${number}`
          : `Aula ${number}`,
      detail: lesson.subject.trim() || "Sem assunto definido na grade",
      lessonKey,
      period: lesson.period,
      lessonNumber: number,
      topic: lesson.topic,
      subject: lesson.subject,
      adjusted,
      warning,
    });
    prev = date;
    cursor = nextClassDay(date, false);
  }

  const first = rows[0]?.date;
  const last = rows[rows.length - 1]?.date;

  // Ensaios de dia fixo: a partir do início das aulas, cada data que bate com
  // uma linha cadastrada (ordem no mês + dia da semana) entra já com o local
  // daquela ocorrência — 1ª terça num lugar, 2ª terça em outro, até a 5ª
  // terça dos meses de 5 semanas. Ensaio que não é do GEM acontece mesmo em
  // férias/feriado; só pula a linha desmarcada ("acontece nas férias" off).
  const rehearsalRules = rehearsalRulesOf(config);
  if (config.rehearsalEnabled && first && last && rehearsalRules.length > 0) {
    const seen = new Set<string>();
    let d = parseDate(first);
    while (toISODate(d) <= last) {
      const iso = toISODate(d);
      const occurrence = Math.ceil(d.getDate() / 7);
      // Último/última do mês: o próximo mesmo dia da semana já cai no
      // mês seguinte.
      const isLastOfMonth =
        addDays(d, 7).getMonth() !== d.getMonth();
      const matching = rehearsalRules.filter(
        (rule) =>
          rule.weekday === d.getDay() &&
          (rule.occurrence === 0 ||
            rule.occurrence === occurrence ||
            (rule.occurrence === -1 && isLastOfMonth)),
      );
      const breakDay = inBreak(iso);
      const holidayDay = !breakDay && isHoliday(iso);
      for (const rule of matching) {
        if ((breakDay || holidayDay) && !ruleHappensDuringBreaks(rule)) continue;
        const place = rule.place.trim();
        const startTime = rule.startTime?.trim() || undefined;
        const endTime = rule.endTime?.trim() || undefined;
        const dedupeKey = `${iso}|${place.toLowerCase()}|${startTime ?? ""}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        const timeLabel = startTime
          ? endTime
            ? `${startTime} às ${endTime}`
            : startTime
          : "";
        rows.push({
          key: `ensaio-${iso}-${rule.id}`,
          date: iso,
          type: "ensaio",
          title: "Ensaio",
          detail: [place, timeLabel].filter(Boolean).join(" · "),
          place: place || undefined,
          startTime,
          endTime,
        });
      }
      d = addDays(d, 1);
    }
  }

  if (first && last) {
    for (const b of config.breaks) {
      if (b.end >= first && b.start <= last) {
        rows.push({
          key: `ferias-${b.id}`,
          date: b.start < first ? first : b.start,
          type: "ferias",
          title: b.name.trim() || "Férias / pausa",
          detail: `De ${fmtBR(b.start)} a ${fmtBR(b.end)} — sem aulas`,
        });
      }
    }
    for (const h of config.holidays) {
      if (h.date >= first && h.date <= last) {
        rows.push({
          key: `feriado-${h.id}`,
          date: h.date,
          type: "feriado",
          title: h.name.trim() || "Feriado",
          detail: "Sem aula",
        });
      }
    }
  }

  const order = { ferias: 0, feriado: 1, aula: 2, avaliacao: 2, ensaio: 3 };
  rows.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (order[a.type] !== order[b.type]) return order[a.type] - order[b.type];
    return (a.startTime ?? "").localeCompare(b.startTime ?? "");
  });

  return {
    rows,
    first,
    last,
    totalLessons: selected.length,
    totalAssessments: selected.filter((l) => l.kind === "avaliacao").length,
    totalRehearsals: rows.filter((r) => r.type === "ensaio").length,
    totalPauses: rows.filter((r) => r.type === "ferias" || r.type === "feriado").length,
  };
}

function modeLabel(mode: Config["mode"]): string {
  return mode === "completo" ? "Curso completo (4 períodos)" : `${mode}º período`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function slugify(text: string): string {
  return (
    text
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "cronograma-gem"
  );
}

function exportCsv(rows: EventRow[], name: string) {
  const typeLabel: Record<EventRow["type"], string> = {
    aula: "Aula",
    avaliacao: "Avaliação",
    ensaio: "Ensaio",
    ferias: "Férias/pausa",
    feriado: "Feriado",
  };
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [
    ["Data", "Dia da semana", "Tipo", "Aula", "Período", "Tópico", "Horário", "Local", "Assunto / descrição"]
      .map(esc)
      .join(";"),
    ...rows.map((r) =>
      [
        fmtBR(r.date),
        weekdayName(r.date),
        typeLabel[r.type],
        r.lessonNumber ? String(r.lessonNumber) : "",
        r.period ? `${r.period}º` : "",
        r.topic ?? "",
        r.startTime ? (r.endTime ? `${r.startTime} às ${r.endTime}` : r.startTime) : "",
        r.place ?? "",
        r.type === "ensaio"
          ? "Ensaio"
          : r.type === "aula" || r.type === "avaliacao"
            ? r.detail
            : r.detail
              ? `${r.title} — ${r.detail}`
              : r.title,
      ]
        .map(esc)
        .join(";"),
    ),
  ];
  downloadBlob(
    new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }),
    `${slugify(name)}.csv`,
  );
}

// PDF simples gerado no aparelho (texto, várias páginas), sem depender de
// biblioteca: fontes padrão Helvetica em WinAnsi (acentos do português ok).
function buildListPdf(title: string, subtitle: string, summary: string, rows: EventRow[]): Blob {
  const typeLabel: Record<EventRow["type"], string> = {
    aula: "Aula",
    avaliacao: "Avaliação",
    ensaio: "Ensaio",
    ferias: "Férias",
    feriado: "Feriado",
  };
  const wrap = (text: string, max: number): string[] => {
    const words = text.split(" ");
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      if ((current + " " + word).trim().length > max && current) {
        lines.push(current);
        current = word;
      } else {
        current = (current + " " + word).trim();
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  type Line = { text: string; size: number; bold?: boolean; gap?: number };
  const lines: Line[] = [
    { text: title, size: 17, bold: true, gap: 8 },
    { text: subtitle, size: 11, gap: 2 },
    { text: summary, size: 10, gap: 10 },
  ];
  for (const r of rows) {
    const head = `${fmtBR(r.date)}  ${WEEKDAYS_SHORT[parseDate(r.date).getDay()] ?? ""}  [${typeLabel[r.type]}]  ${r.title}${r.topic ? ` · ${r.topic}` : ""}`;
    lines.push({ text: head, size: 10.5, bold: r.type !== "ensaio", gap: 1 });
    for (const part of wrap(r.detail, 92)) {
      lines.push({ text: `    ${part}`, size: 10, gap: 0 });
    }
    lines[lines.length - 1] = { ...(lines[lines.length - 1] as Line), gap: 5 };
  }
  lines.push({ text: "", size: 9, gap: 4 });
  lines.push({
    text: "Grade: 1º período conforme os Planos de Aulas do MSA;",
    size: 8.5,
  });
  lines.push({
    text: "períodos 2 a 4 conforme GEM - MSA - Acesso rápido.pdf V1.1 (Drive). Curso: 63 aulas.",
    size: 8.5,
  });

  const sanitize = (s: string) =>
    s
      .replace(/[—–]/g, "-")
      .replace(/·/g, "-")
      .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");

  const pages: Line[][] = [];
  let page: Line[] = [];
  let y = 800;
  for (const line of lines) {
    const height = line.size + 4 + (line.gap ?? 0);
    if (y - height < 48 && page.length > 0) {
      pages.push(page);
      page = [];
      y = 800;
    }
    page.push(line);
    y -= height;
  }
  if (page.length > 0) pages.push(page);

  const objects: string[] = [];
  const pageIds: number[] = [];
  // 1: catálogo, 2: páginas, 3: fonte normal, 4: fonte negrito; páginas a partir de 5.
  pages.forEach((pageLines, i) => {
    const contentId = 5 + i * 2;
    const pageId = contentId + 1;
    pageIds.push(pageId);
    let stream = "";
    let cy = 800;
    for (const line of pageLines) {
      cy -= line.size + 4;
      stream += `BT /${line.bold ? "F2" : "F1"} ${line.size} Tf 48 ${cy.toFixed(1)} Td (${sanitize(line.text)}) Tj ET\n`;
      cy -= line.gap ?? 0;
    }
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}endstream`;
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
  });
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  const maxId = objects.length - 1;
  for (let id = 1; id <= maxId; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id] ?? ""}\nendobj\n`;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${maxId + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= maxId; id++) {
    pdf += `${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return new Blob([bytes], { type: "application/pdf" });
}

const inputClass =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base text-[var(--text)] outline-none focus:border-[var(--accent)]";
const labelClass = "block text-sm font-medium text-[var(--text)] mb-1";

export function App() {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}) });
  const [tab, setTab] = useState<"cronograma" | "grade" | "salvos">("cronograma");
  const [config, setConfig] = useState<Config>(() => exampleConfig());
  const [isExample, setIsExample] = useState(true);
  const [loadedId, setLoadedId] = useState<number | null>(null);
  const [scheduleName, setScheduleName] = useState("Exemplo — 1º período");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState<"tudo" | "aulas" | "ensaios" | "pausas">("tudo");
  const [viewMode, setViewMode] = useState<"lista" | "calendario">("lista");
  const [icsSettings, setIcsSettings] = useState<IcsSettings>(() => {
    try {
      const raw = localStorage.getItem("cronograma-gem-ics");
      if (raw) {
        return { ...DEFAULT_ICS_SETTINGS, ...(JSON.parse(raw) as Partial<IcsSettings>) };
      }
    } catch {
      // sem memória do último uso; ficam os padrões
    }
    return DEFAULT_ICS_SETTINGS;
  });
  const [adjustingKey, setAdjustingKey] = useState<string | null>(null);
  const [adjustDate, setAdjustDate] = useState("");
  const [gradeDraft, setGradeDraft] = useState<GradeDraft | null>(null);
  const [gradePeriod, setGradePeriod] = useState(1);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  // Prévia do PDF gerado, apresentada na tela cheia, página a página,
  // só com Fechar.
  const [pdfPreview, setPdfPreview] = useState<{
    url: string;
    filename: string;
    titulo: string;
  } | null>(null);
  const initialized = useRef(false);
  const [holidayStatus, setHolidayStatus] = useState("");
  const [holidayLoading, setHolidayLoading] = useState(false);
  const lastHolidayFetch = useRef("");

  const lessons = state.data?.lessons ?? [];
  const schedules = state.data?.schedules ?? [];

  // Ao abrir: se já há cronograma salvo, reabre o mais recente; senão, o
  // exemplo editável fica na tela para ver funcionando.
  useEffect(() => {
    if (!state.data || initialized.current) return;
    initialized.current = true;
    const latest = state.data.schedules[0];
    if (latest) {
      setConfig(normalizeConfig(latest.config));
      setLoadedId(latest.id);
      setScheduleName(latest.name);
      setIsExample(false);
    }
  }, [state.data]);

  const schedule = useMemo(() => buildSchedule(lessons, config), [lessons, config]);
  const visibleRows = schedule.rows.filter((r) => {
    if (filter === "aulas") return r.type === "aula" || r.type === "avaliacao";
    if (filter === "ensaios") return r.type === "ensaio";
    if (filter === "pausas") return r.type === "ferias" || r.type === "feriado";
    return true;
  });
  const todayIso = toISODate(new Date());
  const nextLessonKey = schedule.rows.find(
    (r) => (r.type === "aula" || r.type === "avaliacao") && r.date >= todayIso,
  )?.key;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });

  const saveSchedule = useMutation({
    mutationFn: (asNew: boolean) =>
      api.saveSchedule({
        id: asNew ? null : loadedId,
        name: scheduleName.trim(),
        config,
      }),
    onSuccess: ({ id }) => {
      setLoadedId(id);
      setIsExample(false);
      setNotice(`Cronograma "${scheduleName.trim()}" salvo.`);
      invalidate();
    },
    onError: (e) => setNotice(`Não deu para salvar: ${e.message}`),
  });

  const deleteSchedule = useMutation({
    mutationFn: (id: number) => api.deleteSchedule({ id }),
    onSuccess: (_data, id) => {
      if (loadedId === id) setLoadedId(null);
      setConfirmDeleteId(null);
      setNotice("Cronograma excluído.");
      invalidate();
    },
    onError: (e) => setNotice(`Não deu para excluir: ${e.message}`),
  });

  const saveGrade = useMutation({
    mutationFn: (draft: GradeDraft) => api.saveGrade({ lessons: draft }),
    onSuccess: () => {
      setNotice("Grade salva. Os próximos cronogramas já usam os assuntos novos.");
      invalidate();
    },
    onError: (e) => setNotice(`Não deu para salvar a grade: ${e.message}`),
  });

  const restoreGrade = useMutation({
    mutationFn: () => api.restoreGrade({}),
    onSuccess: (data) => {
      setGradeDraft(
        data.lessons.map((l) => ({
          period: l.period,
          topic: l.topic,
          subject: l.subject,
          kind: l.kind,
        })),
      );
      setConfirmRestore(false);
      setNotice("Grade original do Drive restaurada.");
      invalidate();
    },
    onError: (e) => setNotice(`Não deu para restaurar: ${e.message}`),
  });

  // Cidade + UF preenchidos: os feriados automáticos entram sozinhos
  // (nacionais, estaduais e municipais quando a base cobre a cidade).
  // Feriado manual fica; automático removido não volta.
  useEffect(() => {
    const city = (config.city ?? "").trim();
    const uf = (config.uf ?? "").trim().toUpperCase();
    if (city.length < 3 || uf.length !== 2) return;
    const startYear = parseDate(config.startDate).getFullYear();
    const fetchKey = `${city.toLowerCase()}|${uf}|${startYear}`;
    if (lastHolidayFetch.current === fetchKey) return;
    const timer = setTimeout(() => {
      lastHolidayFetch.current = fetchKey;
      setHolidayLoading(true);
      api
        .fetchHolidays({ city, uf, startYear })
        .then((result) => {
          setHolidayStatus(result.message);
          if (!result.ok) return;
          setConfig((current) => {
            const excluded = new Set(current.excludedHolidays ?? []);
            const manual = current.holidays.filter((h) => !h.origin);
            const manualKeys = new Set(manual.map((h) => holidayKey(h.name, h.date)));
            const auto = result.holidays
              .filter((h) => !excluded.has(holidayKey(h.name, h.date)))
              .filter((h) => !manualKeys.has(holidayKey(h.name, h.date)))
              .map((h) => ({
                id: `auto-${h.date}-${h.origin}`,
                name: h.name,
                date: h.date,
                origin: h.origin,
              }));
            return { ...current, holidays: [...manual, ...auto] };
          });
        })
        .catch(() =>
          setHolidayStatus(
            "Não consegui buscar os feriados agora — adicione manualmente abaixo.",
          ),
        )
        .finally(() => setHolidayLoading(false));
    }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.city, config.uf, config.startDate]);

  function patchConfig(patch: Partial<Config>) {
    setConfig((c) => ({ ...c, ...patch }));
    setNotice("");
  }

  function openGradeTab() {
    setTab("grade");
    setGradeDraft(
      lessons.map((l) => ({
        period: l.period,
        topic: l.topic,
        subject: l.subject,
        kind: l.kind,
      })),
    );
    setConfirmRestore(false);
  }

  function openSchedule(id: number) {
    const found = schedules.find((s) => s.id === id);
    if (!found) return;
    setConfig(normalizeConfig(found.config));
    setLoadedId(found.id);
    setScheduleName(found.name);
    setIsExample(false);
    setTab("cronograma");
    setNotice(`Cronograma "${found.name}" aberto.`);
  }

  function applyAdjust(lessonKey: string) {
    if (!adjustDate) return;
    const overrides = config.overrides.filter((o) => o.key !== lessonKey);
    overrides.push({ key: lessonKey, date: adjustDate });
    patchConfig({ overrides });
    setAdjustingKey(null);
    setNotice("Data ajustada; as aulas seguintes foram empurradas a partir dela.");
  }

  function clearAdjust(lessonKey: string) {
    patchConfig({ overrides: config.overrides.filter((o) => o.key !== lessonKey) });
    setAdjustingKey(null);
  }

  const summaryText =
    schedule.first && schedule.last
      ? `${fmtBR(schedule.first)} a ${fmtBR(schedule.last)} · ${schedule.totalLessons} aulas` +
        (schedule.totalAssessments > 0
          ? ` (inclui ${schedule.totalAssessments} avaliação${schedule.totalAssessments > 1 ? "ões" : ""})`
          : "") +
        ` · ${schedule.totalRehearsals} ensaios · ${schedule.totalPauses} pausa${schedule.totalPauses === 1 ? "" : "s"}`
      : "Sem aulas na grade selecionada.";

  const pdfTitle = config.turma.trim()
    ? `Cronograma GEM — ${config.turma.trim()}`
    : "Cronograma GEM";
  const scheduleSubtitle = `${modeLabel(config.mode)} · aula toda ${WEEKDAYS[config.classWeekday]}${rehearsalPhrase(config) ? ` · ${rehearsalPhrase(config)}` : ""}`;
  const calendarMonths = useMemo(
    () => buildCalendarMonths(schedule.rows, config.breaks),
    [schedule.rows, config.breaks],
  );

  function updateIcsSettings(patch: Partial<IcsSettings>) {
    setIcsSettings((current) => {
      const next = { ...current, ...patch };
      try {
        localStorage.setItem("cronograma-gem-ics", JSON.stringify(next));
      } catch {
        // memória opcional; a exportação funciona sem ela
      }
      return next;
    });
  }

  function presentPdf(blob: Blob, filename: string, titulo: string) {
    if (pdfPreview) URL.revokeObjectURL(pdfPreview.url);
    setPdfPreview({ url: URL.createObjectURL(blob), filename, titulo });
  }

  function fecharPdf() {
    if (pdfPreview) URL.revokeObjectURL(pdfPreview.url);
    setPdfPreview(null);
  }

  function downloadCalendarPdf() {
    if (calendarMonths.length === 0) return;
    setViewMode("calendario");
    const bytes = buildCalendarPdf(calendarMonths, {
      title: pdfTitle,
      subtitle: scheduleSubtitle,
    });
    presentPdf(
      new Blob([bytes as BlobPart], { type: "application/pdf" }),
      `${slugify(pdfTitle)}-calendario.pdf`,
      "Calendário para imprimir",
    );
    setNotice(
      `Calendário gerado em PDF e aberto na tela: ${calendarMonths.length} ${calendarMonths.length === 1 ? "mês" : "meses"}, um por página em A4 paisagem, pronto para imprimir.`,
    );
  }

  function downloadListPdf() {
    presentPdf(
      buildListPdf(pdfTitle, scheduleSubtitle, summaryText, schedule.rows),
      `${slugify(pdfTitle)}.pdf`,
      "Cronograma em lista",
    );
    setNotice(
      `Lista gerada em PDF e aberta na tela: ${schedule.rows.length} linhas — aulas, ensaios, férias e feriados.`,
    );
  }

  function downloadIcs() {
    const ics = buildIcs(
      schedule.rows,
      config.breaks,
      config.holidays,
      { turma: config.turma, modeLabel: modeLabel(config.mode), calendarName: pdfTitle },
      icsSettings,
    );
    downloadBlob(
      new Blob([ics], { type: "text/calendar;charset=utf-8" }),
      `${slugify(pdfTitle)}.ics`,
    );
    setNotice(
      "Arquivo .ics gerado. Importe na sua agenda para as aulas e ensaios virarem eventos com horário.",
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto max-w-6xl px-4 pb-16">
        <header className="no-print pt-5 pb-4">
          <p className="text-sm text-[var(--dim)]">
            Grupo de Estudos Musicais · Método MSA
          </p>
          <h1
            className="text-3xl font-bold leading-tight"
            style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
          >
            Cronograma de aulas
          </h1>
          <p className="mt-1 text-sm text-[var(--dim)]">
            Data inicial, dia de aula, ensaios, férias e feriados — o
            cronograma sai pronto abaixo.
          </p>
        </header>

        <nav aria-label="Seções" className="no-print mb-5 flex gap-2">
          {(
            [
              ["cronograma", "Cronograma", CalendarDays],
              ["grade", "Grade", ListMusic],
              ["salvos", `Salvos${schedules.length ? ` (${schedules.length})` : ""}`, FolderOpen],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={() => (key === "grade" ? openGradeTab() : setTab(key))}
              className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold sm:flex-none sm:px-5 ${
                tab === key
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "bg-[var(--surface)] text-[var(--text)] border border-[var(--border)]"
              }`}
            >
              <Icon size={18} aria-hidden />
              {label}
            </button>
          ))}
        </nav>

        {notice && (
          <p
            role="status"
            className="no-print mb-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm"
          >
            {notice}
          </p>
        )}

        {state.isPending && <p className="py-10 text-center text-[var(--dim)]">Carregando a grade…</p>}
        {state.error && (
          <p className="py-10 text-center text-[var(--danger)]">
            Não deu para carregar: {state.error.message}
          </p>
        )}

        {state.data && tab === "cronograma" && (
          <div className="grid gap-6 lg:grid-cols-[370px_1fr] lg:items-start print:block">
            <section
              aria-label="Configuração do cronograma"
              className="no-print rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 lg:sticky lg:top-4"
            >
              {isExample && (
                <p className="mb-4 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-sm">
                  <strong>Exemplo editável:</strong> já vem preenchido para você
                  ver funcionando — troque as datas, remova as férias de
                  exemplo e monte o da sua turma.
                </p>
              )}

              <div className="space-y-4">
                <div>
                  <label htmlFor="turma" className={labelClass}>
                    Nome da turma (opcional)
                  </label>
                  <input
                    id="turma"
                    className={inputClass}
                    placeholder="Ex.: Turma 2027 — Itápolis"
                    maxLength={80}
                    value={config.turma}
                    onChange={(e) => patchConfig({ turma: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-[1fr_92px] gap-3">
                  <div>
                    <label htmlFor="cidade" className={labelClass}>
                      Cidade
                    </label>
                    <input
                      id="cidade"
                      className={inputClass}
                      placeholder="Ex.: Itápolis"
                      maxLength={80}
                      value={config.city ?? ""}
                      onChange={(e) => patchConfig({ city: e.target.value })}
                    />
                  </div>
                  <div>
                    <label htmlFor="uf" className={labelClass}>
                      UF
                    </label>
                    <select
                      id="uf"
                      className={inputClass}
                      value={config.uf ?? ""}
                      onChange={(e) => patchConfig({ uf: e.target.value })}
                    >
                      <option value="">—</option>
                      {UFS.map((uf) => (
                        <option key={uf} value={uf}>
                          {uf}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="-mt-2 text-xs text-[var(--dim)]" role="status">
                  {holidayLoading
                    ? "Buscando os feriados da cidade…"
                    : holidayStatus ||
                      "Com cidade e UF, os feriados entram automáticos."}
                </p>

                <div>
                  <label htmlFor="periodo" className={labelClass}>
                    Período
                  </label>
                  <select
                    id="periodo"
                    className={inputClass}
                    value={config.mode}
                    onChange={(e) =>
                      patchConfig({ mode: e.target.value as Config["mode"], overrides: [] })
                    }
                  >
                    <option value="1">1º período (15 aulas)</option>
                    <option value="2">2º período (16 aulas)</option>
                    <option value="3">3º período (16 aulas)</option>
                    <option value="4">4º período (16 aulas)</option>
                    <option value="completo">Curso completo — 4 períodos encadeados</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="data-inicial" className={labelClass}>
                      Data inicial
                    </label>
                    <input
                      id="data-inicial"
                      type="date"
                      className={inputClass}
                      value={config.startDate}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (!value) return;
                        patchConfig({
                          startDate: value,
                          classWeekday: parseDate(value).getDay(),
                        });
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="dia-aula" className={labelClass}>
                      Dia de aula
                    </label>
                    <select
                      id="dia-aula"
                      className={inputClass}
                      value={config.classWeekday}
                      onChange={(e) => {
                        const weekday = Number(e.target.value);
                        let start = parseDate(config.startDate);
                        while (start.getDay() !== weekday) start = addDays(start, 1);
                        patchConfig({ classWeekday: weekday, startDate: toISODate(start) });
                      }}
                    >
                      {WEEKDAYS.map((name, i) => (
                        <option key={name} value={i}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="-mt-2 text-xs text-[var(--dim)]">
                  A primeira aula cai no primeiro dia de aula a partir da data
                  inicial, fora de férias e feriados.
                </p>

                <div className="rounded-xl border border-[var(--border)] p-3">
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-[var(--accent)]"
                      checked={config.rehearsalEnabled}
                      onChange={(e) => patchConfig({ rehearsalEnabled: e.target.checked })}
                    />
                    <Music4 size={18} aria-hidden />
                    Ensaios
                  </label>
                  {config.rehearsalEnabled && (
                    <RehearsalsEditor
                      rules={rehearsalRulesOf(config)}
                      onChange={(rehearsals) =>
                        patchConfig({
                          rehearsals,
                          rehearsalWeekday:
                            rehearsals[0]?.weekday ?? config.rehearsalWeekday,
                        })
                      }
                    />
                  )}
                </div>

                <BreaksEditor
                  breaks={config.breaks}
                  onChange={(breaks) => patchConfig({ breaks })}
                  defaultStart={config.startDate}
                />
                <HolidaysEditor
                  holidays={config.holidays}
                  onChange={(holidays, removedAuto) =>
                    patchConfig({
                      holidays,
                      excludedHolidays: removedAuto
                        ? [
                            ...(config.excludedHolidays ?? []),
                            holidayKey(removedAuto.name, removedAuto.date),
                          ]
                        : config.excludedHolidays,
                    })
                  }
                  defaultDate={config.startDate}
                />
              </div>
            </section>

            <section aria-label="Cronograma gerado">
              <div
                className={`rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 ${
                  viewMode === "calendario" ? "no-print" : ""
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2
                    className="text-2xl font-bold"
                    style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
                  >
                    {config.turma.trim() || modeLabel(config.mode)}
                  </h2>
                  <span className="text-sm text-[var(--dim)]">{modeLabel(config.mode)}</span>
                </div>
                <p className="mt-1 text-sm text-[var(--dim)]">{summaryText}</p>
                {schedule.first && (
                  <p className="mt-1 text-sm">
                    Aula toda <strong>{WEEKDAYS[config.classWeekday]}</strong>
                    {rehearsalPhrase(config) && (
                      <>
                        {" "}· <strong>{rehearsalPhrase(config)}</strong>
                      </>
                    )}
                  </p>
                )}

                <div className="no-print mt-4 flex flex-wrap items-center gap-2">
                  <div
                    className="flex overflow-hidden rounded-xl border border-[var(--border)]"
                    role="group"
                    aria-label="Forma de ver o cronograma"
                  >
                    <button
                      type="button"
                      aria-pressed={viewMode === "lista"}
                      onClick={() => setViewMode("lista")}
                      className={`flex min-h-11 items-center gap-2 px-3 text-sm font-semibold sm:px-4 ${
                        viewMode === "lista"
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "bg-[var(--surface)]"
                      }`}
                    >
                      <List size={17} aria-hidden />
                      Lista
                    </button>
                    <button
                      type="button"
                      aria-pressed={viewMode === "calendario"}
                      onClick={() => setViewMode("calendario")}
                      className={`flex min-h-11 items-center gap-2 px-3 text-sm font-semibold sm:px-4 ${
                        viewMode === "calendario"
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "bg-[var(--surface)]"
                      }`}
                    >
                      <CalendarDays size={17} aria-hidden />
                      Calendário mensal
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={downloadCalendarPdf}
                    disabled={calendarMonths.length === 0}
                    className="flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-4 font-semibold text-[var(--on-accent)] disabled:opacity-50"
                  >
                    <Printer size={18} aria-hidden />
                    Imprimir calendário (PDF)
                  </button>
                  <span className="text-xs text-[var(--dim)]">
                    Grade mês a mês, um mês por página em A4 paisagem.
                  </span>
                </div>

                {viewMode === "lista" && (
                <div className="no-print mt-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar cronograma">
                  {(
                    [
                      ["tudo", "Tudo"],
                      ["aulas", "Só aulas"],
                      ["ensaios", "Só ensaios"],
                      ["pausas", "Só pausas"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={filter === key}
                      onClick={() => setFilter(key)}
                      className={`min-h-10 rounded-full px-4 text-sm font-medium ${
                        filter === key
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "border border-[var(--border)] bg-[var(--surface)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                )}

                <div className="no-print mt-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
                  <input
                    aria-label="Nome para salvar o cronograma"
                    className={inputClass}
                    placeholder="Nome do cronograma"
                    maxLength={100}
                    value={scheduleName}
                    onChange={(e) => setScheduleName(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={saveSchedule.isPending || !scheduleName.trim()}
                    onClick={() => saveSchedule.mutate(false)}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 font-semibold text-[var(--on-accent)] disabled:opacity-50"
                  >
                    <Save size={18} aria-hidden />
                    {loadedId ? "Salvar alterações" : "Salvar"}
                  </button>
                  <button
                    type="button"
                    onClick={downloadListPdf}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-4 font-semibold"
                  >
                    <FileText size={18} aria-hidden />
                    PDF (lista)
                  </button>
                  <button
                    type="button"
                    onClick={() => exportCsv(schedule.rows, pdfTitle)}
                    className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-4 font-semibold"
                  >
                    <FileSpreadsheet size={18} aria-hidden />
                    CSV / planilha
                  </button>
                </div>
                {loadedId !== null && (
                  <button
                    type="button"
                    disabled={saveSchedule.isPending || !scheduleName.trim()}
                    onClick={() => saveSchedule.mutate(true)}
                    className="no-print mt-2 min-h-10 text-sm font-medium text-[var(--accent)] underline disabled:opacity-50"
                  >
                    Salvar como novo cronograma
                  </button>
                )}

                <details className="no-print mt-3 rounded-xl border border-[var(--border)] p-3">
                  <summary className="flex min-h-10 cursor-pointer items-center text-sm font-medium">
                    Extra: exportar para a agenda do celular ou computador (.ics)
                  </summary>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="ics-aula-inicio" className={labelClass}>
                        Início da aula
                      </label>
                      <input
                        id="ics-aula-inicio"
                        type="time"
                        className={inputClass}
                        value={icsSettings.classStart}
                        onChange={(e) => updateIcsSettings({ classStart: e.target.value })}
                      />
                    </div>
                    <div>
                      <label htmlFor="ics-aula-duracao" className={labelClass}>
                        Duração da aula (min)
                      </label>
                      <input
                        id="ics-aula-duracao"
                        type="number"
                        min={15}
                        max={600}
                        step={15}
                        className={inputClass}
                        value={icsSettings.classDurationMin}
                        onChange={(e) =>
                          updateIcsSettings({ classDurationMin: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div>
                      <label htmlFor="ics-ensaio-inicio" className={labelClass}>
                        Ensaio sem horário — início
                      </label>
                      <input
                        id="ics-ensaio-inicio"
                        type="time"
                        className={inputClass}
                        value={icsSettings.rehearsalStart}
                        onChange={(e) =>
                          updateIcsSettings({ rehearsalStart: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label htmlFor="ics-ensaio-duracao" className={labelClass}>
                        Ensaio sem horário — duração (min)
                      </label>
                      <input
                        id="ics-ensaio-duracao"
                        type="number"
                        min={15}
                        max={600}
                        step={15}
                        className={inputClass}
                        value={icsSettings.rehearsalDurationMin}
                        onChange={(e) =>
                          updateIcsSettings({ rehearsalDurationMin: Number(e.target.value) })
                        }
                      />
                    </div>
                  </div>
                  <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-[var(--accent)]"
                      checked={icsSettings.includeBreaks}
                      onChange={(e) =>
                        updateIcsSettings({ includeBreaks: e.target.checked })
                      }
                    />
                    Incluir férias e feriados como evento de dia inteiro
                  </label>
                  <button
                    type="button"
                    onClick={downloadIcs}
                    className="flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] px-4 font-semibold"
                  >
                    <CalendarClock size={18} aria-hidden />
                    Exportar calendário (.ics)
                  </button>
                  <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
                    Para importar: no Google Agenda, Configurações → Importar e
                    exportar → Importar; no iPhone/Mac, abra o arquivo .ics e
                    confirme; no Outlook, Adicionar calendário → Carregar de
                    arquivo. Horários no fuso de Brasília (America/Sao_Paulo).
                  </p>
                </details>
              </div>

              {viewMode === "lista" ? (
              <ol className="mt-4 space-y-2">
                {visibleRows.map((row) => (
                  <li
                    key={row.key}
                    className={`rounded-2xl border bg-[var(--surface)] p-3 sm:p-4 ${
                      row.key === nextLessonKey
                        ? "border-[var(--accent)] ring-1 ring-[var(--accent)]"
                        : "border-[var(--border)]"
                    } ${row.type === "ferias" || row.type === "feriado" ? "opacity-90" : ""}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-14 shrink-0 text-center">
                        <div
                          className="text-2xl font-bold leading-none"
                          style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
                        >
                          {parseDate(row.date).getDate()}
                        </div>
                        <div className="mt-1 text-xs uppercase tracking-wide text-[var(--dim)]">
                          {MONTHS_SHORT[parseDate(row.date).getMonth()]}/
                          {String(parseDate(row.date).getFullYear()).slice(2)}
                        </div>
                        <div className="text-xs text-[var(--dim)]">
                          {WEEKDAYS_SHORT[parseDate(row.date).getDay()]}
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{row.title}</span>
                          <TypeBadge type={row.type} />
                          {row.key === nextLessonKey && (
                            <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-semibold text-[var(--on-accent)]">
                              próxima aula
                            </span>
                          )}
                          {row.adjusted && (
                            <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs text-[var(--dim)]">
                              data ajustada
                            </span>
                          )}
                        </div>
                        {row.topic && (
                          <p className="mt-0.5 text-sm font-medium text-[var(--accent)]">
                            {row.topic}
                          </p>
                        )}
                        {row.detail && (
                          <p className="mt-0.5 text-sm text-[var(--dim)]">{row.detail}</p>
                        )}
                        {row.warning && (
                          <p className="mt-1 flex items-start gap-1 text-sm text-[var(--danger)]">
                            <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" />
                            {row.warning}
                          </p>
                        )}
                        {(row.type === "aula" || row.type === "avaliacao") && row.lessonKey && (
                          <div className="no-print mt-2">
                            {adjustingKey === row.lessonKey ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="date"
                                  aria-label={`Nova data da ${row.title}`}
                                  className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base"
                                  value={adjustDate}
                                  onChange={(e) => setAdjustDate(e.target.value)}
                                />
                                <button
                                  type="button"
                                  onClick={() => applyAdjust(row.lessonKey as string)}
                                  disabled={!adjustDate}
                                  className="min-h-10 rounded-lg bg-[var(--accent)] px-3 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50"
                                >
                                  Aplicar e empurrar as seguintes
                                </button>
                                {row.adjusted && (
                                  <button
                                    type="button"
                                    onClick={() => clearAdjust(row.lessonKey as string)}
                                    className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-medium"
                                  >
                                    Voltar ao automático
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-label="Cancelar ajuste de data"
                                  onClick={() => setAdjustingKey(null)}
                                  className="flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-[var(--border)]"
                                >
                                  <X size={16} aria-hidden />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustingKey(row.lessonKey as string);
                                  setAdjustDate(row.date);
                                }}
                                className="flex min-h-9 items-center gap-1 text-sm font-medium text-[var(--accent)]"
                              >
                                <CalendarClock size={16} aria-hidden />
                                Ajustar data desta aula
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
                {visibleRows.length === 0 && (
                  <li className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-[var(--dim)]">
                    Nada neste filtro.
                  </li>
                )}
              </ol>
              ) : (
                <div className="mt-4 space-y-6 print:mt-0 print:space-y-0">
                  {calendarMonths.map((month) => (
                    <CalendarMonthView
                      key={`${month.year}-${month.month}`}
                      month={month}
                      title={pdfTitle}
                      subtitle={scheduleSubtitle}
                      todayIso={todayIso}
                      showPeriod={config.mode === "completo"}
                    />
                  ))}
                  {calendarMonths.length === 0 && (
                    <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-[var(--dim)]">
                      Sem aulas na grade selecionada para montar o calendário.
                    </p>
                  )}
                </div>
              )}

              <p className="no-print mt-4 text-xs leading-relaxed text-[var(--dim)]">
                Fonte da grade: 1º período conforme os{" "}
                <em>Planos de Aulas do MSA</em>; períodos 2, 3 e 4 conforme{" "}
                <em>GEM - MSA - Acesso rápido.pdf</em> V1.1, do seu Drive.
                Curso completo: 63 aulas (15 + 16 + 16 + 16).
              </p>
            </section>
          </div>
        )}

        {state.data && tab === "grade" && gradeDraft && (
          <section aria-label="Grade de assuntos editável">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
              <h2
                className="text-2xl font-bold"
                style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
              >
                Grade de assuntos
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
                Grade completa do seu Drive: o 1º período (15 aulas) veio dos{" "}
                <em>Planos de Aulas do MSA</em> e os períodos 2, 3 e 4 (16
                aulas cada) do <em>GEM - MSA - Acesso rápido.pdf</em> V1.1 —
                curso de 63 aulas. Você pode ajustar qualquer assunto aqui;
                fica salvo para os próximos cronogramas.
              </p>

              <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Período da grade">
                {[1, 2, 3, 4].map((period) => {
                  const count = gradeDraft.filter((l) => l.period === period).length;
                  const filled = gradeDraft.filter(
                    (l) => l.period === period && l.subject.trim(),
                  ).length;
                  return (
                    <button
                      key={period}
                      type="button"
                      aria-pressed={gradePeriod === period}
                      onClick={() => setGradePeriod(period)}
                      className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${
                        gradePeriod === period
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "border border-[var(--border)]"
                      }`}
                    >
                      {period}º período · {filled}/{count}
                    </button>
                  );
                })}
              </div>

              <ol className="mt-4 space-y-3">
                {gradeDraft
                  .map((lesson, index) => ({ lesson, index }))
                  .filter(({ lesson }) => lesson.period === gradePeriod)
                  .map(({ lesson, index }, position) => (
                    <li
                      key={index}
                      className="rounded-xl border border-[var(--border)] p-3"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="font-semibold">
                          Aula {position + 1}
                          {lesson.kind === "avaliacao" ? " · Avaliação" : ""}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remover aula ${position + 1} do ${gradePeriod}º período`}
                          onClick={() =>
                            setGradeDraft(gradeDraft.filter((_, i) => i !== index))
                          }
                          className="flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--danger)]"
                        >
                          <Trash2 size={16} aria-hidden />
                        </button>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-[180px_1fr_150px]">
                        <input
                          aria-label={`Tópico da aula ${position + 1}`}
                          className={inputClass}
                          placeholder="Tópico (ex.: 2.1)"
                          maxLength={120}
                          value={lesson.topic}
                          onChange={(e) => {
                            const next = [...gradeDraft];
                            next[index] = { ...lesson, topic: e.target.value };
                            setGradeDraft(next);
                          }}
                        />
                        <input
                          aria-label={`Assunto da aula ${position + 1}`}
                          className={inputClass}
                          placeholder="Assunto da aula"
                          maxLength={300}
                          value={lesson.subject}
                          onChange={(e) => {
                            const next = [...gradeDraft];
                            next[index] = { ...lesson, subject: e.target.value };
                            setGradeDraft(next);
                          }}
                        />
                        <select
                          aria-label={`Tipo da aula ${position + 1}`}
                          className={inputClass}
                          value={lesson.kind}
                          onChange={(e) => {
                            const next = [...gradeDraft];
                            next[index] = {
                              ...lesson,
                              kind: e.target.value as "aula" | "avaliacao",
                            };
                            setGradeDraft(next);
                          }}
                        >
                          <option value="aula">Aula</option>
                          <option value="avaliacao">Avaliação</option>
                        </select>
                      </div>
                    </li>
                  ))}
              </ol>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = [...gradeDraft];
                    let insertAt = next.length;
                    for (let i = next.length - 1; i >= 0; i--) {
                      if (next[i]?.period === gradePeriod) {
                        insertAt = i + 1;
                        break;
                      }
                    }
                    next.splice(insertAt, 0, {
                      period: gradePeriod,
                      topic: "",
                      subject: "",
                      kind: "aula",
                    });
                    setGradeDraft(next);
                  }}
                  className="flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] px-4 font-semibold"
                >
                  <Plus size={18} aria-hidden />
                  Adicionar aula no {gradePeriod}º período
                </button>
                <button
                  type="button"
                  disabled={saveGrade.isPending}
                  onClick={() => saveGrade.mutate(gradeDraft)}
                  className="flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 font-semibold text-[var(--on-accent)] disabled:opacity-50"
                >
                  <Save size={18} aria-hidden />
                  Salvar grade
                </button>
                {confirmRestore ? (
                  <>
                    <button
                      type="button"
                      disabled={restoreGrade.isPending}
                      onClick={() => restoreGrade.mutate()}
                      className="flex min-h-11 items-center gap-2 rounded-lg bg-[var(--danger)] px-4 font-semibold text-white disabled:opacity-50"
                    >
                      Confirmar: apagar edições e restaurar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRestore(false)}
                      className="min-h-11 rounded-lg border border-[var(--border)] px-4 font-semibold"
                    >
                      Cancelar
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRestore(true)}
                    className="flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] px-4 font-semibold"
                  >
                    <RotateCcw size={18} aria-hidden />
                    Restaurar grade original do Drive
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {state.data && tab === "salvos" && (
          <section aria-label="Cronogramas salvos">
            {schedules.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
                <GraduationCap size={36} aria-hidden className="mx-auto text-[var(--dim)]" />
                <p className="mt-3 font-semibold">Nenhum cronograma salvo ainda</p>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  Monte o cronograma na aba Cronograma, dê um nome e toque em
                  Salvar — ele fica aqui para reabrir quando quiser.
                </p>
                <button
                  type="button"
                  onClick={() => setTab("cronograma")}
                  className="mt-4 min-h-11 rounded-lg bg-[var(--accent)] px-5 font-semibold text-[var(--on-accent)]"
                >
                  Montar cronograma
                </button>
              </div>
            ) : (
              <ul className="space-y-3">
                {schedules.map((s) => (
                  <li
                    key={s.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-lg font-semibold">{s.name}</p>
                        <p className="text-sm text-[var(--dim)]">
                          {s.config.turma.trim() ? `${s.config.turma.trim()} · ` : ""}
                          {modeLabel(s.config.mode)} · início {fmtBR(s.config.startDate)} (
                          {weekdayName(s.config.startDate)})
                          {rehearsalPhrase(s.config)
                            ? ` · ${rehearsalPhrase(s.config)}`
                            : ""}
                        </p>
                        <p className="text-xs text-[var(--dim)]">
                          Salvo em {new Date(s.updatedAt).toLocaleString("pt-BR")}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => openSchedule(s.id)}
                          className="flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 font-semibold text-[var(--on-accent)]"
                        >
                          <FolderOpen size={18} aria-hidden />
                          Abrir
                        </button>
                        {confirmDeleteId === s.id ? (
                          <>
                            <button
                              type="button"
                              disabled={deleteSchedule.isPending}
                              onClick={() => deleteSchedule.mutate(s.id)}
                              className="min-h-11 rounded-lg bg-[var(--danger)] px-4 font-semibold text-white disabled:opacity-50"
                            >
                              Confirmar exclusão
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-11 rounded-lg border border-[var(--border)] px-4 font-semibold"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Excluir cronograma ${s.name}`}
                            onClick={() => setConfirmDeleteId(s.id)}
                            className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--danger)]"
                          >
                            <Trash2 size={18} aria-hidden />
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <footer className="no-print mt-10 flex items-center gap-2 text-xs text-[var(--dim)]">
          <Download size={14} aria-hidden />
          Calendário imprimível em PDF (um mês por página), lista em PDF e CSV
          com todas as linhas — aulas, ensaios, férias e feriados.
        </footer>
      </main>

      {pdfPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Prévia do PDF: ${pdfPreview.titulo}`}
          className="no-print fixed inset-0 z-50 flex flex-col bg-[var(--bg)]"
        >
          <SafeAreaTopScrim backgroundColor="var(--bg)" />
          <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-2 px-4 py-3">
            <h2
              className="text-lg font-bold"
              style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
            >
              {pdfPreview.titulo}
            </h2>
            <span className="w-full text-xs text-[var(--dim)] sm:w-auto sm:flex-1">
              {pdfPreview.filename}
            </span>
            <button
              type="button"
              onClick={fecharPdf}
              className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 font-semibold"
            >
              <X size={18} aria-hidden />
              Fechar
            </button>
          </div>
          <div className="mx-auto w-full max-w-4xl flex-1 overflow-hidden px-4 pb-6">
            <iframe
              src={pdfPreview.url}
              title={`PDF ${pdfPreview.titulo}`}
              className="h-full w-full border-0"
            />
          </div>
        </div>
      )}
    </div>
  );
}

const CALENDAR_CHIP_STYLES: Record<
  EventRow["type"],
  { label: string; className: string; Icon: typeof GraduationCap }
> = {
  aula: {
    label: "Aula",
    className: "bg-[var(--accent-soft)] text-[var(--accent)]",
    Icon: GraduationCap,
  },
  avaliacao: {
    label: "Avaliação",
    className: "bg-[var(--gold-soft)] text-[var(--gold)]",
    Icon: ClipboardCheck,
  },
  ensaio: {
    label: "Ensaio",
    className: "bg-[var(--green-soft)] text-[var(--green)]",
    Icon: Music4,
  },
  ferias: {
    label: "Férias/pausa",
    className: "bg-[var(--danger-soft)] text-[var(--danger)]",
    Icon: Palmtree,
  },
  feriado: {
    label: "Feriado",
    className: "bg-[var(--danger-soft)] text-[var(--danger)]",
    Icon: PartyPopper,
  },
};

function CalendarLegend() {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Legenda do calendário">
      {(Object.keys(CALENDAR_CHIP_STYLES) as Array<EventRow["type"]>).map((type) => {
        const { label, className, Icon } = CALENDAR_CHIP_STYLES[type];
        return (
          <li
            key={type}
            className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${className}`}
          >
            <Icon size={12} aria-hidden />
            {label}
          </li>
        );
      })}
    </ul>
  );
}

function CalendarChip({
  type,
  label,
  shortLabel,
}: {
  type: EventRow["type"];
  label: string;
  shortLabel?: string;
}) {
  const { className, Icon } = CALENDAR_CHIP_STYLES[type];
  return (
    <span
      className={`flex items-start gap-1 rounded-md px-1 py-0.5 text-[9px] font-bold leading-tight sm:text-[11px] ${className}`}
    >
      <Icon size={12} aria-hidden className="mt-px hidden shrink-0 sm:block" />
      <span className="min-w-0 break-words sm:hidden">{shortLabel ?? label}</span>
      <span className="hidden min-w-0 break-words sm:inline">{label}</span>
    </span>
  );
}

function CalendarMonthView({
  month,
  title,
  subtitle,
  todayIso,
  showPeriod,
}: {
  month: CalendarMonth;
  title: string;
  subtitle: string;
  todayIso: string;
  showPeriod: boolean;
}) {
  return (
    <section
      aria-label={`Calendário de ${month.label}`}
      className="calendar-sheet rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-5 print:break-after-page print:rounded-none print:border-0 print:p-0 last:print:break-after-auto"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs text-[var(--dim)]">
            {title} · {subtitle}
          </p>
          <h3
            className="text-2xl font-bold leading-tight"
            style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
          >
            {month.label.charAt(0).toUpperCase() + month.label.slice(1)}
          </h3>
        </div>
        <CalendarLegend />
      </div>

      <div className="mt-3 grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--border)]">
        {WEEKDAY_NAMES.map((name, i) => (
          <div
            key={name}
            className="bg-[var(--accent-soft)] py-1.5 text-center text-[11px] font-bold text-[var(--accent)] sm:text-sm"
          >
            <span className="sm:hidden">{WEEKDAYS_SHORT[i]}</span>
            <span className="hidden capitalize sm:inline">{name}</span>
          </div>
        ))}
        {month.weeks.flatMap((week, weekIndex) =>
          week.map((day, dayIndex) => {
            if (!day) {
              return (
                <div
                  key={`${weekIndex}-${dayIndex}`}
                  className="min-h-[76px] bg-[var(--bg)] sm:min-h-[104px] print:min-h-[25mm]"
                />
              );
            }
            return (
              <div
                key={day.date}
                className="min-h-[76px] bg-[var(--surface)] p-1 sm:min-h-[104px] sm:p-1.5 print:min-h-[25mm]"
                style={
                  day.breakName
                    ? {
                        backgroundImage:
                          "repeating-linear-gradient(45deg, var(--danger-soft) 0 6px, var(--surface) 6px 12px)",
                      }
                    : undefined
                }
              >
                <span
                  className={`inline-block text-sm font-bold ${
                    day.date === todayIso
                      ? "rounded-full bg-[var(--accent)] px-1.5 text-[var(--on-accent)]"
                      : ""
                  }`}
                >
                  {day.day}
                </span>
                <div className="mt-1 space-y-1">
                  {day.breakName && (
                    <CalendarChip type="ferias" label={day.breakName} shortLabel="Férias" />
                  )}
                  {day.events.map((event) => (
                    <div key={event.key}>
                      <CalendarChip
                        type={event.type}
                        shortLabel={
                          event.type === "avaliacao" ? "Aval." : undefined
                        }
                        label={
                          event.type === "aula"
                            ? `${showPeriod && event.period ? `${event.period}º · ` : ""}Aula ${event.lessonNumber ?? ""}`
                            : event.type === "avaliacao"
                              ? "Avaliação"
                              : event.type === "ensaio"
                                ? event.startTime
                                  ? `Ensaio ${event.startTime}`
                                  : "Ensaio"
                                : event.title
                        }
                      />
                      {(event.type === "aula" || event.type === "avaliacao") && (
                        <p className="mt-0.5 hidden text-[10px] leading-tight text-[var(--dim)] line-clamp-2 md:block">
                          {event.topic ? `${event.topic} · ` : ""}
                          {event.detail}
                        </p>
                      )}
                      {event.type === "ensaio" && event.place && (
                        <p className="mt-0.5 hidden text-[10px] leading-tight text-[var(--dim)] line-clamp-2 md:block">
                          {event.place}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          }),
        )}
      </div>
    </section>
  );
}

function TypeBadge({ type }: { type: EventRow["type"] }) {
  const styles: Record<EventRow["type"], { label: string; className: string }> = {
    aula: { label: "aula", className: "bg-[var(--accent-soft)] text-[var(--accent)]" },
    avaliacao: { label: "avaliação", className: "bg-[var(--gold-soft)] text-[var(--gold)]" },
    ensaio: { label: "ensaio", className: "bg-[var(--green-soft)] text-[var(--green)]" },
    ferias: { label: "férias/pausa", className: "bg-[var(--danger-soft)] text-[var(--danger)]" },
    feriado: { label: "feriado", className: "bg-[var(--danger-soft)] text-[var(--danger)]" },
  };
  const style = styles[type];
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${style.className}`}>
      {style.label}
    </span>
  );
}

function RehearsalsEditor({
  rules,
  onChange,
}: {
  rules: RehearsalRule[];
  onChange: (rules: RehearsalRule[]) => void;
}) {
  const update = (id: string, patch: Partial<RehearsalRule>) =>
    onChange(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const singleWeekly =
    rules.length === 1 && rules[0]?.occurrence === 0 ? rules[0] : undefined;
  const seen = new Set<string>();
  let hasDuplicate = false;
  for (const rule of rules) {
    const key = `${rule.weekday}-${rule.occurrence}`;
    if (seen.has(key)) hasDuplicate = true;
    seen.add(key);
    if (rule.occurrence === 0 && rules.some((r) => r !== rule && r.weekday === rule.weekday)) {
      hasDuplicate = true;
    }
    // “Último” coincide com a 4ª/5ª do mesmo dia conforme o mês.
    if (
      rule.occurrence === -1 &&
      rules.some(
        (r) =>
          r !== rule &&
          r.weekday === rule.weekday &&
          (r.occurrence === 4 || r.occurrence === 5),
      )
    ) {
      hasDuplicate = true;
    }
  }
  return (
    <div className="mt-1">
      <p className="text-xs text-[var(--dim)]">
        Uma linha por ensaio do mês — ex.: 1ª terça num local, 2ª terça em
        outro. A 5ª só cai nos meses de 5 semanas; “Último” cai todo mês
        (ex.: último sábado do GEM — desmarque “acontece nas férias”).
      </p>
      <ul className="mt-3 space-y-3">
        {rules.map((rule, i) => (
          <li key={rule.id} className="rounded-lg bg-[var(--bg)] p-3">
            <div className="grid grid-cols-[104px_1fr_auto] items-end gap-2">
              <div>
                <label
                  htmlFor={`ensaio-ordem-${rule.id}`}
                  className="mb-1 block text-xs text-[var(--dim)]"
                >
                  Ordem
                </label>
                <select
                  id={`ensaio-ordem-${rule.id}`}
                  aria-label={`Ordem do ensaio ${i + 1} no mês`}
                  className={inputClass}
                  value={rule.occurrence}
                  onChange={(e) => update(rule.id, { occurrence: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4, 5].map((occurrence) => (
                    <option key={occurrence} value={occurrence}>
                      {ordinalLabel(rule.weekday, occurrence)}
                    </option>
                  ))}
                  <option value={-1}>{ordinalLabel(rule.weekday, -1)}</option>
                  <option value={0}>Todas</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor={`ensaio-dia-${rule.id}`}
                  className="mb-1 block text-xs text-[var(--dim)]"
                >
                  Dia
                </label>
                <select
                  id={`ensaio-dia-${rule.id}`}
                  aria-label={`Dia da semana do ensaio ${i + 1}`}
                  className={inputClass}
                  value={rule.weekday}
                  onChange={(e) => update(rule.id, { weekday: Number(e.target.value) })}
                >
                  {WEEKDAYS.map((name, weekday) => (
                    <option key={name} value={weekday}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                aria-label={`Remover ensaio ${i + 1} (${rehearsalRuleLabel(rule)})`}
                onClick={() => onChange(rules.filter((r) => r.id !== rule.id))}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--danger)]"
              >
                <Trash2 size={16} aria-hidden />
              </button>
            </div>
            <div className="mt-2">
              <label
                htmlFor={`ensaio-local-${rule.id}`}
                className="mb-1 block text-xs text-[var(--dim)]"
              >
                Local
              </label>
              <input
                id={`ensaio-local-${rule.id}`}
                aria-label={`Local do ensaio ${i + 1} (${rehearsalRuleLabel(rule)})`}
                className={inputClass}
                placeholder="Local do ensaio"
                maxLength={80}
                value={rule.place}
                onChange={(e) => update(rule.id, { place: e.target.value })}
              />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor={`ensaio-inicio-${rule.id}`}
                  className="mb-1 block text-xs text-[var(--dim)]"
                >
                  Horário — início
                </label>
                <input
                  id={`ensaio-inicio-${rule.id}`}
                  type="time"
                  aria-label={`Horário de início do ensaio ${i + 1} (${rehearsalRuleLabel(rule)})`}
                  className={inputClass}
                  value={rule.startTime ?? ""}
                  onChange={(e) => update(rule.id, { startTime: e.target.value })}
                />
              </div>
              <div>
                <label
                  htmlFor={`ensaio-fim-${rule.id}`}
                  className="mb-1 block text-xs text-[var(--dim)]"
                >
                  Horário — fim
                </label>
                <input
                  id={`ensaio-fim-${rule.id}`}
                  type="time"
                  aria-label={`Horário de fim do ensaio ${i + 1} (${rehearsalRuleLabel(rule)})`}
                  className={inputClass}
                  value={rule.endTime ?? ""}
                  onChange={(e) => update(rule.id, { endTime: e.target.value })}
                />
              </div>
            </div>
            <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-[var(--accent)]"
                aria-label={`Ensaio ${i + 1} (${rehearsalRuleLabel(rule)}) acontece nas férias e feriados`}
                checked={ruleHappensDuringBreaks(rule)}
                onChange={(e) => update(rule.id, { duringBreaks: e.target.checked })}
              />
              <span>Acontece nas férias e feriados</span>
            </label>
          </li>
        ))}
      </ul>
      {rules.length === 0 && (
        <p className="mt-3 text-sm text-[var(--dim)]">
          Nenhum ensaio cadastrado.
        </p>
      )}
      {hasDuplicate && (
        <p className="mt-3 flex items-start gap-1 text-sm text-[var(--danger)]">
          <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" />
          Tem linha repetida ou “Todas” junto de outra no mesmo dia da semana:
          confira a ordem de cada ensaio para não cair dois no mesmo dia.
        </p>
      )}
      <button
        type="button"
        onClick={() => {
          const last = rules[rules.length - 1];
          const next: RehearsalRule =
            last && last.occurrence >= 1 && last.occurrence < 5
              ? {
                  id: uid(),
                  weekday: last.weekday,
                  occurrence: last.occurrence + 1,
                  place: "",
                  startTime: last.startTime ?? "",
                  endTime: last.endTime ?? "",
                  duringBreaks: ruleHappensDuringBreaks(last),
                }
              : {
                  id: uid(),
                  weekday: last?.weekday ?? 2,
                  occurrence: 1,
                  place: "",
                  startTime: last?.startTime ?? "",
                  endTime: last?.endTime ?? "",
                  duringBreaks: last ? ruleHappensDuringBreaks(last) : true,
                };
          onChange([...rules, next]);
        }}
        className="mt-3 flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] px-4 text-sm font-semibold"
      >
        <Plus size={16} aria-hidden />
        Adicionar ensaio
      </button>
      {singleWeekly && (
        <button
          type="button"
          onClick={() => {
            const weekday = singleWeekly.weekday;
            onChange(
              [1, 2, 3, 4, 5].map((occurrence) => ({
                id: uid(),
                weekday,
                occurrence,
                place: singleWeekly.place,
                startTime: singleWeekly.startTime ?? "",
                endTime: singleWeekly.endTime ?? "",
                duringBreaks: ruleHappensDuringBreaks(singleWeekly),
              })),
            );
          }}
          className="mt-2 flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] px-4 text-sm font-semibold"
        >
          <Music4 size={16} aria-hidden />
          Virar rodízio: {ordinalLabel(singleWeekly.weekday, 1)} a{" "}
          {ordinalLabel(singleWeekly.weekday, 5)} {WEEKDAYS[singleWeekly.weekday]},
          cada uma num local
        </button>
      )}
    </div>
  );
}

function BreaksEditor({
  breaks,
  onChange,
  defaultStart,
}: {
  breaks: BreakItem[];
  onChange: (breaks: BreakItem[]) => void;
  defaultStart: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border)] p-3">
      <p className="flex items-center gap-2 font-medium">
        <Palmtree size={18} aria-hidden />
        Férias e pausas
      </p>
      <p className="mt-1 text-xs text-[var(--dim)]">Sem aulas nesses dias.</p>
      <ul className="mt-3 space-y-3">
        {breaks.map((b, i) => (
          <li key={b.id} className="rounded-lg bg-[var(--bg)] p-3">
            <div className="flex items-center gap-2">
              <input
                aria-label={`Nome das férias ${i + 1}`}
                className={inputClass}
                placeholder="Nome (ex.: Férias de julho)"
                maxLength={80}
                value={b.name}
                onChange={(e) =>
                  onChange(breaks.map((x) => (x.id === b.id ? { ...x, name: e.target.value } : x)))
                }
              />
              <button
                type="button"
                aria-label={`Remover ${b.name || "férias"}`}
                onClick={() => onChange(breaks.filter((x) => x.id !== b.id))}
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--danger)]"
              >
                <Trash2 size={16} aria-hidden />
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div>
                <label htmlFor={`ferias-inicio-${b.id}`} className="mb-1 block text-xs text-[var(--dim)]">
                  Começa
                </label>
                <input
                  id={`ferias-inicio-${b.id}`}
                  type="date"
                  className={inputClass}
                  value={b.start}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    onChange(
                      breaks.map((x) => (x.id === b.id ? { ...x, start: e.target.value } : x)),
                    );
                  }}
                />
              </div>
              <div>
                <label htmlFor={`ferias-fim-${b.id}`} className="mb-1 block text-xs text-[var(--dim)]">
                  Termina
                </label>
                <input
                  id={`ferias-fim-${b.id}`}
                  type="date"
                  className={inputClass}
                  value={b.end}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    onChange(
                      breaks.map((x) => (x.id === b.id ? { ...x, end: e.target.value } : x)),
                    );
                  }}
                />
              </div>
            </div>
            {b.end < b.start && (
              <p className="mt-2 flex items-center gap-1 text-sm text-[var(--danger)]">
                <TriangleAlert size={16} aria-hidden />
                A data final está antes da inicial.
              </p>
            )}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          const start = addDays(parseDate(defaultStart), 28);
          onChange([
            ...breaks,
            {
              id: uid(),
              name: "",
              start: toISODate(start),
              end: toISODate(addDays(start, 13)),
            },
          ]);
        }}
        className="mt-3 flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] px-4 text-sm font-semibold"
      >
        <Plus size={16} aria-hidden />
        Adicionar férias/pausa
      </button>
    </div>
  );
}

function HolidaysEditor({
  holidays: unsorted,
  onChange,
  defaultDate,
}: {
  holidays: HolidayItem[];
  onChange: (holidays: HolidayItem[], removedAuto?: HolidayItem) => void;
  defaultDate: string;
}) {
  const holidays = [...unsorted].sort((a, b) =>
    a.date === b.date ? a.name.localeCompare(b.name) : a.date < b.date ? -1 : 1,
  );
  return (
    <div className="rounded-xl border border-[var(--border)] p-3">
      <p className="flex items-center gap-2 font-medium">
        <PartyPopper size={18} aria-hidden />
        Feriados
      </p>
      <p className="mt-1 text-xs text-[var(--dim)]">
        Automáticos pela cidade. Sem aula nesses dias — remova ou adicione se
        precisar.
      </p>
      <ul className="mt-3 space-y-3">
        {holidays.map((h, i) => (
          <li key={h.id} className="rounded-lg bg-[var(--bg)] p-3">
            <div className="flex items-center gap-2">
              <input
                aria-label={`Nome do feriado ${i + 1}`}
                className={inputClass}
                placeholder="Nome (ex.: Corpus Christi)"
                maxLength={80}
                value={h.name}
                onChange={(e) =>
                  onChange(
                    holidays.map((x) =>
                      x.id === h.id ? { ...x, name: e.target.value, origin: undefined } : x,
                    ),
                  )
                }
              />
              <button
                type="button"
                aria-label={`Remover feriado ${h.name || i + 1}`}
                onClick={() =>
                  onChange(
                    holidays.filter((x) => x.id !== h.id),
                    h.origin ? h : undefined,
                  )
                }
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--danger)]"
              >
                <Trash2 size={16} aria-hidden />
              </button>
            </div>
            {h.origin && (
              <p className="mt-1 text-xs text-[var(--dim)]">
                Feriado {h.origin} (automático)
              </p>
            )}
            <div className="mt-2">
              <label htmlFor={`feriado-data-${h.id}`} className="mb-1 block text-xs text-[var(--dim)]">
                Data
              </label>
              <input
                id={`feriado-data-${h.id}`}
                type="date"
                className={inputClass}
                value={h.date}
                onChange={(e) => {
                  if (!e.target.value) return;
                  onChange(
                    holidays.map((x) =>
                      x.id === h.id ? { ...x, date: e.target.value, origin: undefined } : x,
                    ),
                  );
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() =>
          onChange([...holidays, { id: uid(), name: "", date: defaultDate }])
        }
        className="mt-3 flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] px-4 text-sm font-semibold"
      >
        <Plus size={16} aria-hidden />
        Adicionar feriado
      </button>
      <p className="mt-3 flex items-start gap-1 text-xs text-[var(--dim)]">
        <Pencil size={14} aria-hidden className="mt-0.5 shrink-0" />
        Precisou mudar uma aula específica? Use “Ajustar data desta aula” na
        lista — as seguintes são empurradas a partir dela.
      </p>
    </div>
  );
}

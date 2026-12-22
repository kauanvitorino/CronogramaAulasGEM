// Exportação em calendário do Cronograma GEM:
// - grade mensal (mês a mês) para a tela e para impressão;
// - PDF A4 paisagem com um mês por página, pronto para imprimir;
// - arquivo .ics (extra) para importar na agenda do celular/computador.
// Funções puras, sem React, para poderem ser conferidas isoladamente.

export type CalEventType = "aula" | "avaliacao" | "ensaio" | "ferias" | "feriado";

export interface CalEvent {
  key: string;
  date: string; // AAAA-MM-DD
  type: CalEventType;
  title: string;
  detail: string;
  lessonKey?: string;
  period?: number;
  lessonNumber?: number;
  topic?: string;
  subject?: string;
  place?: string;
  startTime?: string; // "HH:MM"
  endTime?: string;
}

export interface BreakRange {
  id: string;
  name: string;
  start: string;
  end: string;
}

export interface HolidayDay {
  id: string;
  name: string;
  date: string;
}

export const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
export const WEEKDAY_NAMES = [
  "domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado",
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
export function fmtBR(value: string): string {
  const d = parseDate(value);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

// ---------------------------------------------------------------- grade mensal

export interface CalendarDay {
  date: string;
  day: number;
  events: CalEvent[];
  breakName: string | null;
}

export interface CalendarMonth {
  year: number;
  month: number; // 0-11
  label: string; // "dezembro de 2026"
  weeks: Array<Array<CalendarDay | null>>;
}

export function buildCalendarMonths(
  events: CalEvent[],
  breaks: BreakRange[],
): CalendarMonth[] {
  const dated = events.filter((e) => e.type !== "ferias");
  if (dated.length === 0) return [];
  const sorted = [...dated].sort((a, b) => (a.date < b.date ? -1 : 1));
  const first = parseDate(sorted[0]?.date ?? "");
  const last = parseDate(sorted[sorted.length - 1]?.date ?? "");

  const byDate = new Map<string, CalEvent[]>();
  for (const event of dated) {
    const list = byDate.get(event.date) ?? [];
    list.push(event);
    byDate.set(event.date, list);
  }
  const breakNameFor = (iso: string): string | null => {
    const found = breaks.find((b) => b.start <= iso && iso <= b.end);
    return found ? found.name.trim() || "Férias / pausa" : null;
  };

  const months: CalendarMonth[] = [];
  let year = first.getFullYear();
  let month = first.getMonth();
  while (year < last.getFullYear() || (year === last.getFullYear() && month <= last.getMonth())) {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const offset = new Date(year, month, 1).getDay(); // domingo = 0
    const cellCount = Math.ceil((offset + daysInMonth) / 7) * 7;
    const cells: Array<CalendarDay | null> = [];
    for (let i = 0; i < cellCount; i++) {
      const day = i - offset + 1;
      if (day < 1 || day > daysInMonth) {
        cells.push(null);
      } else {
        const iso = toISODate(new Date(year, month, day));
        cells.push({
          date: iso,
          day,
          events: byDate.get(iso) ?? [],
          breakName: breakNameFor(iso),
        });
      }
    }
    const weeks: Array<Array<CalendarDay | null>> = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    months.push({
      year,
      month,
      label: `${MONTH_NAMES[month] ?? ""} de ${year}`,
      weeks,
    });
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }
  return months;
}

// ---------------------------------------------------------------- .ics (extra)

export interface IcsSettings {
  classStart: string; // "HH:MM"
  classDurationMin: number;
  rehearsalStart: string;
  rehearsalDurationMin: number;
  includeBreaks: boolean;
}

export const DEFAULT_ICS_SETTINGS: IcsSettings = {
  classStart: "09:00",
  classDurationMin: 120,
  rehearsalStart: "19:30",
  rehearsalDurationMin: 90,
  includeBreaks: true,
};

function icsEscape(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;
  for (const char of line) {
    const charBytes = encoder.encode(char).length;
    if (currentBytes + charBytes > limit && current) {
      parts.push(current);
      current = char;
      currentBytes = charBytes;
      limit = 74; // linhas de continuação começam com um espaço
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current) parts.push(current);
  return parts.join("\r\n ");
}

function compactDate(iso: string): string {
  return iso.replace(/-/g, "");
}

function localDateTime(iso: string, time: string, addMinutes: number): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  const hours = match ? Math.min(23, Number(match[1])) : 9;
  const minutes = match ? Math.min(59, Number(match[2])) : 0;
  const date = parseDate(iso);
  date.setHours(hours, minutes + addMinutes, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `T${pad(date.getHours())}${pad(date.getMinutes())}00`
  );
}

function clampDuration(value: number, fallback: number): number {
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.max(15, Math.min(600, Math.round(value)));
}

const ICS_COLORS: Record<CalEventType, string> = {
  aula: "#2f5aa8",
  avaliacao: "#b8860b",
  ensaio: "#1e8a57",
  ferias: "#c0392b",
  feriado: "#c0392b",
};
const ICS_CATEGORIES: Record<CalEventType, string> = {
  aula: "GEM,Aula",
  avaliacao: "GEM,Avaliação",
  ensaio: "GEM,Ensaio",
  ferias: "GEM,Férias",
  feriado: "GEM,Feriado",
};

export function buildIcs(
  events: CalEvent[],
  breaks: BreakRange[],
  holidays: HolidayDay[],
  meta: { turma: string; modeLabel: string; calendarName: string },
  settings: IcsSettings,
): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp =
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Cronograma GEM//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(meta.calendarName)}`,
    "X-WR-TIMEZONE:America/Sao_Paulo",
    "BEGIN:VTIMEZONE",
    "TZID:America/Sao_Paulo",
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    "TZOFFSETFROM:-0300",
    "TZOFFSETTO:-0300",
    "TZNAME:-03",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];

  const pushEvent = (fields: string[]) => {
    lines.push("BEGIN:VEVENT", ...fields, "END:VEVENT");
  };

  const timed = events
    .filter((e) => e.type === "aula" || e.type === "avaliacao" || e.type === "ensaio")
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  for (const event of timed) {
    const isRehearsal = event.type === "ensaio";
    const start =
      isRehearsal && event.startTime?.trim()
        ? event.startTime.trim()
        : isRehearsal
          ? settings.rehearsalStart
          : settings.classStart;
    const minutesOf = (time: string) => {
      const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
      return match ? Number(match[1]) * 60 + Number(match[2]) : null;
    };
    const startMin = minutesOf(start);
    const endMin =
      isRehearsal && event.endTime?.trim() ? minutesOf(event.endTime.trim()) : null;
    const duration =
      startMin !== null && endMin !== null && endMin > startMin
        ? endMin - startMin
        : isRehearsal
          ? clampDuration(settings.rehearsalDurationMin, DEFAULT_ICS_SETTINGS.rehearsalDurationMin)
          : clampDuration(settings.classDurationMin, DEFAULT_ICS_SETTINGS.classDurationMin);

    let summary: string;
    if (event.type === "ensaio") {
      summary = "GEM — Ensaio";
    } else if (event.type === "avaliacao") {
      summary =
        event.period && meta.modeLabel.includes("completo")
          ? `GEM — Avaliação do Período (${event.period}º período)`
          : "GEM — Avaliação do Período";
    } else {
      const subject = (event.subject ?? "").trim();
      const topic = (event.topic ?? "").trim();
      summary =
        `GEM — Aula ${event.lessonNumber ?? ""}` +
        (event.period && meta.modeLabel.includes("completo") ? ` (${event.period}º período)` : "") +
        (subject ? `: ${subject}` : "") +
        (topic ? ` (${topic})` : "");
    }

    const description = [
      meta.turma.trim() ? `Turma: ${meta.turma.trim()}` : "",
      event.period ? `Período: ${event.period}º período` : `Período: ${meta.modeLabel}`,
      event.topic?.trim() ? `Tópico: ${event.topic.trim()}` : "",
      event.type === "ensaio"
        ? [
            event.place?.trim() ? `Local: ${event.place.trim()}` : "",
            event.startTime?.trim()
              ? `Horário: ${event.startTime.trim()}${event.endTime?.trim() ? ` às ${event.endTime.trim()}` : ""}`
              : "",
          ]
            .filter(Boolean)
            .join("\n")
        : (event.subject ?? "").trim()
          ? `Assunto: ${(event.subject ?? "").trim()}`
          : "Sem assunto definido na grade.",
    ]
      .filter(Boolean)
      .join("\n");

    pushEvent([
      `UID:${event.key}-${event.date}@cronograma-gem`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=America/Sao_Paulo:${localDateTime(event.date, start, 0)}`,
      `DTEND;TZID=America/Sao_Paulo:${localDateTime(event.date, start, duration)}`,
      `SUMMARY:${icsEscape(summary)}`,
      `DESCRIPTION:${icsEscape(description)}`,
      ...(event.type === "ensaio" && event.place?.trim()
        ? [`LOCATION:${icsEscape(event.place.trim())}`]
        : []),
      `CATEGORIES:${ICS_CATEGORIES[event.type]}`,
      `COLOR:${ICS_COLORS[event.type]}`,
      "STATUS:CONFIRMED",
    ]);
  }

  if (settings.includeBreaks) {
    for (const b of breaks) {
      const endExclusive = toISODate(addDays(parseDate(b.end), 1));
      pushEvent([
        `UID:ferias-${b.id}-${b.start}@cronograma-gem`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${compactDate(b.start)}`,
        `DTEND;VALUE=DATE:${compactDate(endExclusive)}`,
        `SUMMARY:${icsEscape(`GEM — ${b.name.trim() || "Férias / pausa"}`)}`,
        `DESCRIPTION:${icsEscape(
          `De ${fmtBR(b.start)} a ${fmtBR(b.end)} — sem aulas.` +
            (meta.turma.trim() ? `\nTurma: ${meta.turma.trim()}` : ""),
        )}`,
        `CATEGORIES:${ICS_CATEGORIES.ferias}`,
        `COLOR:${ICS_COLORS.ferias}`,
        "TRANSP:TRANSPARENT",
      ]);
    }
    for (const h of holidays) {
      const endExclusive = toISODate(addDays(parseDate(h.date), 1));
      pushEvent([
        `UID:feriado-${h.id}-${h.date}@cronograma-gem`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${compactDate(h.date)}`,
        `DTEND;VALUE=DATE:${compactDate(endExclusive)}`,
        `SUMMARY:${icsEscape(`GEM — ${h.name.trim() || "Feriado"}`)}`,
        `DESCRIPTION:${icsEscape("Sem aula.")}`,
        `CATEGORIES:${ICS_CATEGORIES.feriado}`,
        `COLOR:${ICS_COLORS.feriado}`,
        "TRANSP:TRANSPARENT",
      ]);
    }
  }

  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

// ------------------------------------------------- PDF do calendário (A4 paisagem)

type Rgb = [number, number, number];
const PDF_COLORS: Record<CalEventType, { fill: Rgb; text: Rgb }> = {
  aula: { fill: [0.88, 0.92, 0.98], text: [0.11, 0.16, 0.29] },
  avaliacao: { fill: [0.98, 0.92, 0.8], text: [0.42, 0.29, 0.05] },
  ensaio: { fill: [0.85, 0.95, 0.89], text: [0.05, 0.35, 0.22] },
  ferias: { fill: [0.98, 0.89, 0.87], text: [0.55, 0.12, 0.09] },
  feriado: { fill: [0.98, 0.89, 0.87], text: [0.55, 0.12, 0.09] },
};
const INK: Rgb = [0.11, 0.16, 0.29];
const DIM: Rgb = [0.36, 0.42, 0.52];
const BORDER: Rgb = [0.78, 0.82, 0.88];
const EMPTY_FILL: Rgb = [0.96, 0.97, 0.98];
const BREAK_FILL: Rgb = [0.99, 0.94, 0.93];

function pdfText(text: string): string {
  return text
    .replace(/[—–]/g, "-")
    .replace(/·/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, Math.max(1, max - 3))}...` : text;
}

function wrapText(text: string, max: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > max && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    } else {
      current = candidate;
    }
  }
  if (lines.length < maxLines && current) lines.push(current);
  if (lines.length === maxLines) {
    const joined = lines.join(" ");
    if (joined.length < text.length) {
      lines[maxLines - 1] = truncate(lines[maxLines - 1] ?? "", max);
    }
  }
  return lines;
}

function chipLabel(event: CalEvent): string {
  if (event.type === "ensaio") {
    return truncate(
      event.startTime?.trim() ? `Ensaio ${event.startTime.trim()}` : "Ensaio",
      24,
    );
  }
  if (event.type === "avaliacao") return "Avaliação";
  if (event.type === "feriado") return truncate(event.title || "Feriado", 24);
  const topic = (event.topic ?? "").trim().replace(/^Tópicos?\s+/i, "");
  return truncate(`Aula ${event.lessonNumber ?? ""}${topic ? ` - ${topic}` : ""}`, 24);
}

export function buildCalendarPdf(
  months: CalendarMonth[],
  meta: { title: string; subtitle: string },
): Uint8Array {
  const W = 842; // A4 paisagem
  const H = 595;
  const MARGIN = 36;
  const CONTENT_W = W - MARGIN * 2;
  const COL_W = CONTENT_W / 7;

  const rgb = (c: Rgb) => `${c[0]} ${c[1]} ${c[2]}`;
  const rect = (ops: string[], x: number, y: number, w: number, h: number, fill: Rgb, stroke?: Rgb) => {
    ops.push(
      `${rgb(fill)} rg${stroke ? ` ${rgb(stroke)} RG 0.7 w` : ""} ` +
        `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re ${stroke ? "B" : "f"}`,
    );
  };
  const text = (
    ops: string[],
    x: number,
    y: number,
    value: string,
    size: number,
    bold: boolean,
    color: Rgb,
  ) => {
    ops.push(
      `BT /${bold ? "F2" : "F1"} ${size} Tf ${rgb(color)} rg ` +
        `${x.toFixed(1)} ${y.toFixed(1)} Td (${pdfText(value)}) Tj ET`,
    );
  };
  const textWidth = (value: string, size: number) => value.length * size * 0.52;

  const pageStreams: string[] = months.map((month, pageIndex) => {
    const ops: string[] = [];
    // Cabeçalho da folha
    text(ops, MARGIN, H - 38, truncate(meta.title, 72), 17, true, INK);
    text(ops, MARGIN, H - 55, truncate(meta.subtitle, 110), 10.5, false, DIM);
    const monthLabel = month.label.charAt(0).toUpperCase() + month.label.slice(1);
    text(ops, MARGIN, H - 80, monthLabel, 15, true, INK);

    // Legenda (cor + rótulo, funciona em preto e branco)
    const legend: Array<[CalEventType, string]> = [
      ["aula", "Aula"],
      ["avaliacao", "Avaliação"],
      ["ensaio", "Ensaio"],
      ["ferias", "Férias/pausa"],
      ["feriado", "Feriado"],
    ];
    const legendWidths = legend.map(([, label]) => 14 + textWidth(label, 8.5) + 10);
    let legendX = W - MARGIN - legendWidths.reduce((a, b) => a + b, 0);
    legend.forEach(([type, label], i) => {
      rect(ops, legendX, H - 84, 10, 10, PDF_COLORS[type].fill, BORDER);
      text(ops, legendX + 13, H - 81.5, label, 8.5, false, INK);
      legendX += legendWidths[i] ?? 0;
    });

    // Grade
    const gridTop = H - 96;
    const headerH = 18;
    const gridBottom = 40;
    const rowsTop = gridTop - headerH;
    const rowH = (rowsTop - gridBottom) / Math.max(1, month.weeks.length);

    WEEKDAY_NAMES.forEach((name, col) => {
      const x = MARGIN + col * COL_W;
      rect(ops, x, rowsTop, COL_W, headerH, [0.9, 0.92, 0.96], BORDER);
      text(
        ops,
        x + (COL_W - textWidth(name, 9.5)) / 2,
        rowsTop + 6,
        name,
        9.5,
        true,
        INK,
      );
    });

    month.weeks.forEach((week, rowIndex) => {
      const yTop = rowsTop - rowIndex * rowH;
      const yBottom = yTop - rowH;
      week.forEach((day, col) => {
        const x = MARGIN + col * COL_W;
        if (!day) {
          rect(ops, x, yBottom, COL_W, rowH, EMPTY_FILL, BORDER);
          return;
        }
        rect(ops, x, yBottom, COL_W, rowH, day.breakName ? BREAK_FILL : [1, 1, 1], BORDER);
        text(ops, x + 5, yTop - 14, String(day.day), 11, true, INK);

        type Chip = { label: string; type: CalEventType; subject?: string };
        const chips: Chip[] = [];
        if (day.breakName) chips.push({ label: truncate(day.breakName, 24), type: "ferias" });
        for (const event of day.events) {
          chips.push({
            label: chipLabel(event),
            type: event.type,
            subject:
              event.type === "aula" || event.type === "avaliacao"
                ? event.detail
                : event.type === "ensaio"
                  ? event.place?.trim() || undefined
                  : undefined,
          });
        }

        let cursorY = yTop - 20; // topo da próxima etiqueta
        chips.forEach((chip, chipIndex) => {
          const chipH = 12;
          if (cursorY - chipH < yBottom + 3) return;
          const colors = PDF_COLORS[chip.type];
          rect(ops, x + 4, cursorY - chipH, COL_W - 8, chipH, colors.fill);
          text(ops, x + 7, cursorY - 9, chip.label, 7.5, true, colors.text);
          cursorY -= chipH + 2;

          if (chip.subject) {
            const remainingChips = chips.length - chipIndex - 1;
            const reserved = remainingChips * 14;
            const available = cursorY - reserved - (yBottom + 3);
            const maxLines = Math.max(0, Math.min(2, Math.floor(available / 9)));
            for (const line of wrapText(chip.subject, 27, maxLines)) {
              text(ops, x + 5, cursorY - 7, line, 7, false, DIM);
              cursorY -= 9;
            }
            if (maxLines > 0) cursorY -= 1;
          }
        });
      });
    });

    text(
      ops,
      MARGIN,
      24,
      `Cronograma GEM - calendário imprimível · página ${pageIndex + 1} de ${months.length}`,
      8,
      false,
      DIM,
    );
    return ops.join("\n");
  });

  // Montagem do PDF (fontes padrão Helvetica em WinAnsi: acentos ok)
  const objects: string[] = [];
  const pageIds: number[] = [];
  pageStreams.forEach((stream, i) => {
    const contentId = 5 + i * 2;
    const pageId = contentId + 1;
    pageIds.push(pageId);
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
  });
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] ` +
    `/Count ${pageIds.length} >>`;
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
  return bytes;
}

// Versão GitHub Pages: sem servidor. Grade editável, cronogramas salvos e
// cache de feriados ficam no aparelho de quem usa (localStorage) — não
// sobem para nenhum servidor e não sincronizam entre aparelhos.
// A busca de feriados roda no navegador, nas mesmas fontes públicas da
// versão original (BrasilAPI + base aberta feriados-municipais-br).

export type Lesson = {
  id: number;
  period: number;
  position: number;
  topic: string;
  subject: string;
  kind: "aula" | "avaliacao";
};

export type RehearsalRule = {
  id: string;
  weekday: number;
  // 0 = toda semana; 1 a 5 = ordem no mês; -1 = último/última do mês
  // (ex.: ensaio do GEM no último sábado, mesmo em mês de 4 sábados).
  occurrence: number;
  place: string;
  startTime?: string;
  endTime?: string;
  // false = para nas férias/feriados (ex.: ensaio do GEM).
  duringBreaks?: boolean;
};

export type ScheduleConfig = {
  turma: string;
  city?: string;
  uf?: string;
  mode: "1" | "2" | "3" | "4" | "completo";
  startDate: string;
  classWeekday: number;
  rehearsalEnabled: boolean;
  rehearsalWeekday: number;
  rehearsals?: RehearsalRule[];
  breaks: Array<{ id: string; name: string; start: string; end: string }>;
  holidays: Array<{
    id: string;
    name: string;
    date: string;
    origin?: "nacional" | "estadual" | "municipal";
  }>;
  excludedHolidays?: string[];
  overrides: Array<{ key: string; date: string }>;
};

export type SavedSchedule = {
  id: number;
  name: string;
  config: ScheduleConfig;
  updatedAt: string;
};

export type State = { lessons: Lesson[]; schedules: SavedSchedule[] };

export type HolidayFetchResult = {
  ok: boolean;
  holidays: Array<{
    name: string;
    date: string;
    origin: "nacional" | "estadual" | "municipal";
  }>;
  municipalFound: boolean;
  cityMatched: boolean;
  message: string;
};

// Grade original: 1º período (15 aulas) dos Planos de Aulas do MSA;
// períodos 2, 3 e 4 (16 aulas cada) do "GEM - MSA - Acesso rápido" V1.1.
// Curso completo: 63 aulas (15 + 16 + 16 + 16).
const FIRST_PERIOD: Array<[string, string, "aula" | "avaliacao"]> = [
  ["Introdução", "Origem e finalidade da orquestra na CCB (aula inaugural)", "aula"],
  ["Tópicos 1.1, 1.2, 1.3", "Música - Som - Elementos - Propriedades", "aula"],
  ["Tópico 1.4", "Notas Musicais", "aula"],
  ["Tópicos 1.5, 1.6", "Pentagrama - Claves", "aula"],
  ["Tópico 2.1", "Figuras Musicais", "aula"],
  ["Tópicos 2.2, 2.3", "Compasso - Barras de Compasso", "aula"],
  ["Tópico 2.4", "Fórmula de Compasso em 4", "aula"],
  ["Tópicos 2.5, 2.6", "Ritmo, Pulsação e Formas de realização de exercícios rítmicos", "aula"],
  ["Tópico 2.6", "Formas de realização de exercícios rítmicos (continuação)", "aula"],
  ["Tópico 3.1", "Endecagrama", "aula"],
  ["Tópico 3.2", "Leitura Rítmica - Leitura Métrica e Solfejo", "aula"],
  ["Tópicos 3.3, 3.4", "Movimentos de Condução – Movimentos de solfejo em 4", "aula"],
  ["Tópico 3.4", "Movimentos de solfejo em 4 (continuação)", "aula"],
  ["Tópico 3.5", "Metrônomo", "aula"],
  ["Tópicos 1.1 a 3.5", "Avaliação do Período", "avaliacao"],
];

const SECOND_PERIOD: Array<[string, string, "aula" | "avaliacao"]> = [
  ["4.1, 4.2, 4.3", "Ligadura. Ponto de aumento. Intervalo.", "aula"],
  ["4.4, 4.5", "Fórmula de Compasso em 3. Movimento de Solfejo em 3. Exercícios.", "aula"],
  ["4.5", "Movimento de Solfejo em 3. Exercícios de Leitura Rítmica.", "aula"],
  ["4.5", "Movimento de Solfejo em 3. Exercícios de Leitura Métrica.", "aula"],
  ["4.5", "Movimento de Solfejo em 3. Exercícios de Leitura Métrica (continuação).", "aula"],
  ["4.6, 4.7", "Fórmula de Compasso em 2. Movimento de Solfejo em 2. Exercícios.", "aula"],
  ["4.7", "Movimento de Solfejo em 2. Exercícios de Leitura Rítmica.", "aula"],
  ["4.7", "Movimento de Solfejo em 2. Exercícios de Leitura Métrica.", "aula"],
  ["4.7", "Movimento de Solfejo em 2. Exercícios de Leitura Métrica (Continuação).", "aula"],
  ["5.1", "Tercinas. Exercícios de Leitura Rítmica e Solfejo. Hinos.", "aula"],
  ["5.1", "Tercinas. Exercícios de Leitura Rítmica e Solfejo. Hinos (Continuação).", "aula"],
  ["5.2", "Fermata. Exercícios.", "aula"],
  ["5.3, 5.4", "Fórmula de Compasso em 6. Movimento de Solfejo em 6. Exercícios.", "aula"],
  ["5.5", "Movimento alternativo de Solfejo em 6. Exercícios.", "aula"],
  ["5.5", "Conclusão dos exercícios individuais.", "aula"],
  ["4.1 a 5.5", "Avaliação do 2º Período.", "avaliacao"],
];

const THIRD_PERIOD: Array<[string, string, "aula" | "avaliacao"]> = [
  ["6.1, 6.2", "Tom e semitom. Acidentes – Sustenido e Bemol.", "aula"],
  ["6.3, 6.4", "Escalas. Escalas Diatônicas.", "aula"],
  ["6.5, 6.6", "Escalas Maiores. Escalas Maiores com Sustenidos. Exercícios.", "aula"],
  ["6.7", "Escalas Maiores com Bemóis. Exercícios.", "aula"],
  ["7.1", "Armadura de Clave.", "aula"],
  ["7.2, 7.3", "Fórmula de Compasso em 9. Movimento de Solfejo em 9.", "aula"],
  ["7.4", "Movimento alternativo para Solfejo em 9. Exercícios.", "aula"],
  ["7.5, 7.6", "Fórmula de Compasso em 12. Movimento de Solfejo em 12. Exercício.", "aula"],
  ["7.7", "Movimento alternativo para Solfejo em 12. Exercícios.", "aula"],
  ["7.7", "Movimento alternativo para Solfejo em 12. Exercícios (Continuação).", "aula"],
  ["7.7", "Movimento alternativo para Solfejo em 12. Exercícios (Continuação).", "aula"],
  ["8.1", "Tonalidade. Exercícios.", "aula"],
  ["8.2", "Acidentes ocorrentes e de precaução. Exercícios.", "aula"],
  ["9.1", "Barra de Compasso – Repetição.", "aula"],
  ["", "Conclusão dos exercícios individuais.", "aula"],
  ["6.1 a 9.1", "Avaliação do 3º Período.", "avaliacao"],
];

const FOURTH_PERIOD: Array<[string, string, "aula" | "avaliacao"]> = [
  ["10.1", "Dinâmica. Exercícios.", "aula"],
  ["11.1, 11.2, 11.3", "Acento métrico. Compasso simples. Compasso composto.", "aula"],
  ["11.4", "Compassos alternados. Exercícios.", "aula"],
  ["12.1, 12.2", "Síncopa. Contratempo. Exercícios.", "aula"],
  ["12.1, 12.2", "Síncopa. Contratempo. Exercícios (Continuação).", "aula"],
  ["13.1", "Ritmos iniciais. Exercícios.", "aula"],
  ["13.1", "Ritmos iniciais. Exercícios (Continuação).", "aula"],
  ["14.1", "Notas Pontuadas. Diferenças na subdivisão. Exercícios.", "aula"],
  ["14.1", "Notas Pontuadas. Diferenças na subdivisão. Exercícios (Continuação).", "aula"],
  ["14.1", "Notas Pontuadas. Diferenças na subdivisão. Exercícios (Continuação).", "aula"],
  ["15.1, 15.2", "Andamento. Modificação de andamento – poco rallentando.", "aula"],
  ["15.3", "Modificação indevida de andamento.", "aula"],
  ["16.1, 16.2", "Frases e Semifrases. Interpretação musical.", "aula"],
  ["16.3", "Indicações interpretativas. Exercícios.", "aula"],
  ["16.3", "Indicações interpretativas. Exercícios (Continuação).", "aula"],
  ["10.1 a 16.3", "Avaliação do 4º Período.", "avaliacao"],
];

function originalLessons(): Lesson[] {
  const byPeriod: Array<
    [number, Array<[string, string, "aula" | "avaliacao"]>]
  > = [
    [1, FIRST_PERIOD],
    [2, SECOND_PERIOD],
    [3, THIRD_PERIOD],
    [4, FOURTH_PERIOD],
  ];
  let id = 0;
  return byPeriod.flatMap(([period, lessons]) =>
    lessons.map(([topic, subject, kind], i) => ({
      id: ++id,
      period,
      position: i + 1,
      topic,
      subject,
      kind,
    })),
  );
}

const GRADE_KEY = "cronograma-gem:grade:v1";
const SCHEDULES_KEY = "cronograma-gem:cronogramas:v1";
const HOLIDAYS_CACHE_PREFIX = "cronograma-gem:feriados:";

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeJson(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}

function loadLessons(): Lesson[] {
  const saved = readJson<Lesson[]>(GRADE_KEY);
  if (Array.isArray(saved) && saved.length > 0) return saved;
  return originalLessons();
}
function loadSchedules(): SavedSchedule[] {
  const saved = readJson<SavedSchedule[]>(SCHEDULES_KEY);
  if (!Array.isArray(saved)) return [];
  return saved
    .filter((s) => s && typeof s.id === "number" && s.config)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
function loadState(): State {
  return { lessons: loadLessons(), schedules: loadSchedules() };
}

// ------------------------------------------------------------- feriados
function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}
async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<unknown>;
}
function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}
function toISODateLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
type AutoHoliday = HolidayFetchResult["holidays"][number];
function expandBaseHolidays(
  entries: Array<{ nome?: string; data?: string; pascoa?: number }>,
  years: number[],
  origin: "estadual" | "municipal",
): AutoHoliday[] {
  const out: AutoHoliday[] = [];
  for (const entry of entries) {
    const name = (entry.nome ?? "").trim();
    if (!name) continue;
    for (const year of years) {
      if (entry.data && /^\d{2}-\d{2}$/.test(entry.data)) {
        out.push({ name, date: `${year}-${entry.data}`, origin });
      } else if (typeof entry.pascoa === "number") {
        const date = easterSunday(year);
        date.setDate(date.getDate() + entry.pascoa);
        out.push({ name, date: toISODateLocal(date), origin });
      }
    }
  }
  return out;
}
async function fetchHolidaysFromSources(
  city: string,
  uf: string,
  startYear: number,
): Promise<HolidayFetchResult> {
  const years = [startYear, startYear + 1, startYear + 2];
  const holidays: AutoHoliday[] = [];
  for (const year of years) {
    const national = (await fetchJson(
      `https://brasilapi.com.br/api/feriados/v1/${year}`,
    )) as Array<{ date?: string; name?: string }>;
    for (const item of national) {
      if (item.date && item.name) {
        holidays.push({ name: item.name.trim(), date: item.date, origin: "nacional" });
      }
    }
  }
  const baseUrl =
    "https://raw.githubusercontent.com/phsa7/feriados-municipais-br/main/data";
  try {
    const state = (await fetchJson(`${baseUrl}/estados/${uf}.json`)) as {
      feriados?: Array<{ nome?: string; data?: string; pascoa?: number }>;
    };
    holidays.push(...expandBaseHolidays(state.feriados ?? [], years, "estadual"));
  } catch {
    // sem estaduais da base: seguem os nacionais
  }
  let cityMatched = false;
  let municipalFound = false;
  try {
    const municipalities = (await fetchJson(
      `https://brasilapi.com.br/api/ibge/municipios/v1/${uf}`,
    )) as Array<{ nome?: string; codigo_ibge?: string }>;
    const wanted = normalizeName(city);
    const found = municipalities.find((m) => normalizeName(m.nome ?? "") === wanted);
    if (found?.codigo_ibge) {
      cityMatched = true;
      try {
        const municipal = (await fetchJson(
          `${baseUrl}/municipios/${uf}/${found.codigo_ibge}.json`,
        )) as { feriados?: Array<{ nome?: string; data?: string; pascoa?: number }> };
        const entries = expandBaseHolidays(municipal.feriados ?? [], years, "municipal");
        if (entries.length > 0) municipalFound = true;
        holidays.push(...entries);
      } catch {
        municipalFound = false;
      }
    }
  } catch {
    // IBGE fora do ar: nacionais + estaduais já valem
  }
  const rank = { municipal: 0, estadual: 1, nacional: 2 } as const;
  const byKey = new Map<string, AutoHoliday>();
  for (const holiday of holidays) {
    const key = `${holiday.date}|${normalizeName(holiday.name)}`;
    const existing = byKey.get(key);
    if (!existing || rank[holiday.origin] < rank[existing.origin]) {
      byKey.set(key, holiday);
    }
  }
  const deduped = [...byKey.values()].sort((a, b) =>
    a.date === b.date ? a.name.localeCompare(b.name) : a.date < b.date ? -1 : 1,
  );
  const message = !cityMatched
    ? `Não achei “${city}” em ${uf} na lista do IBGE — entraram os feriados nacionais e estaduais. Confira o nome da cidade.`
    : municipalFound
      ? `Feriados de ${city}/${uf}: nacionais, estaduais e municipais automáticos.`
      : `Feriados de ${city}/${uf}: nacionais e estaduais automáticos. Os municipais ainda não estão na base — adicione abaixo os da sua cidade.`;
  return { ok: true, holidays: deduped, municipalFound, cityMatched, message };
}

export const api = {
  async getState(_args: Record<string, never>): Promise<State> {
    return loadState();
  },

  async saveGrade(args: {
    lessons: Array<{
      period: number;
      topic: string;
      subject: string;
      kind: "aula" | "avaliacao";
    }>;
  }): Promise<State> {
    const counters = new Map<number, number>();
    let id = 0;
    const lessons = args.lessons.map((lesson) => {
      const position = (counters.get(lesson.period) ?? 0) + 1;
      counters.set(lesson.period, position);
      return { ...lesson, id: ++id, position };
    });
    writeJson(GRADE_KEY, lessons);
    return loadState();
  },

  async restoreGrade(_args: Record<string, never>): Promise<State> {
    writeJson(GRADE_KEY, originalLessons());
    return loadState();
  },

  async saveSchedule(args: {
    id: number | null;
    name: string;
    config: ScheduleConfig;
  }): Promise<{ id: number }> {
    const name = args.name.trim();
    if (!name) throw new Error("Dê um nome ao cronograma");
    const schedules = loadSchedules();
    const now = new Date().toISOString();
    if (args.id !== null) {
      const existing = schedules.find((s) => s.id === args.id);
      if (existing) {
        existing.name = name;
        existing.config = args.config;
        existing.updatedAt = now;
        writeJson(SCHEDULES_KEY, schedules);
        return { id: existing.id };
      }
    }
    const id = schedules.reduce((max, s) => Math.max(max, s.id), 0) + 1;
    schedules.push({ id, name, config: args.config, updatedAt: now });
    writeJson(SCHEDULES_KEY, schedules);
    return { id };
  },

  async deleteSchedule(args: { id: number }): Promise<{ ok: boolean }> {
    writeJson(
      SCHEDULES_KEY,
      loadSchedules().filter((s) => s.id !== args.id),
    );
    return { ok: true };
  },

  async fetchHolidays(args: {
    city: string;
    uf: string;
    startYear: number;
  }): Promise<HolidayFetchResult> {
    const city = args.city.trim();
    const uf = args.uf.trim().toUpperCase();
    const cacheKey = `${HOLIDAYS_CACHE_PREFIX}${uf}:${normalizeName(city)}:${args.startYear}`;
    const cached = readJson<{ fetchedAt: number; result: HolidayFetchResult }>(
      cacheKey,
    );
    if (cached && Date.now() - cached.fetchedAt < 30 * 24 * 60 * 60 * 1000) {
      return cached.result;
    }
    try {
      const result = await fetchHolidaysFromSources(city, uf, args.startYear);
      writeJson(cacheKey, { fetchedAt: Date.now(), result });
      return result;
    } catch {
      if (cached) return cached.result;
      return {
        ok: false,
        holidays: [],
        municipalFound: false,
        cityMatched: false,
        message:
          "Não consegui buscar os feriados agora. Confira a cidade/UF ou adicione os feriados manualmente abaixo.",
      };
    }
  },
};

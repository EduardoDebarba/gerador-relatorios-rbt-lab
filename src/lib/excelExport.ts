import * as XLSX from 'xlsx';
import { GeneratedReport, ReportRecord } from '../types.js';
import { performCalculations } from './calculations.js';
import { generateInsights } from './insights.js';

const MONTH_NAMES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export function formatMonthLabel(report?: GeneratedReport): string {
  if (!report) return '';

  const formatMonthYear = (str: string): string => {
    if (!str) return '';
    const trimmed = str.trim();
    const hasPtMonth = MONTH_NAMES_PT.some((m) =>
      trimmed.toLowerCase().includes(m.toLowerCase())
    );
    if (hasPtMonth) return trimmed;

    const iso = trimmed.match(/^(\d{4})[-/](\d{1,2})/);
    if (iso) {
      const mIdx = parseInt(iso[2], 10) - 1;
      if (mIdx >= 0 && mIdx < 12) return `${MONTH_NAMES_PT[mIdx]}/${iso[1]}`;
    }

    const br = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (br) {
      const mIdx = parseInt(br[2], 10) - 1;
      if (mIdx >= 0 && mIdx < 12) return `${MONTH_NAMES_PT[mIdx]}/${br[3]}`;
    }

    const my = trimmed.match(/^(\d{1,2})\/(\d{4})/);
    if (my) {
      const mIdx = parseInt(my[1], 10) - 1;
      if (mIdx >= 0 && mIdx < 12) return `${MONTH_NAMES_PT[mIdx]}/${my[2]}`;
    }

    return trimmed;
  };

  if (report.charts?.volumeMensal && report.charts.volumeMensal.length > 0) {
    const uniqueMonths = Array.from(
      new Set(report.charts.volumeMensal.map((i) => formatMonthYear(i.month)).filter(Boolean))
    );
    if (uniqueMonths.length === 1) return uniqueMonths[0];
    if (uniqueMonths.length === 2) return uniqueMonths.join(' e ');
    if (uniqueMonths.length > 2) return `${uniqueMonths[0]} a ${uniqueMonths[uniqueMonths.length - 1]}`;
  }

  if (report.periodStart) {
    const s = formatMonthYear(report.periodStart);
    const e = report.periodEnd ? formatMonthYear(report.periodEnd) : '';
    if (s && e && s !== e) return `${s} a ${e}`;
    if (s) return s;
  }

  if (report.createdAt) {
    const d = new Date(report.createdAt);
    if (!isNaN(d.getTime())) {
      return `${MONTH_NAMES_PT[d.getMonth()]}/${d.getFullYear()}`;
    }
  }

  return '';
}

export function getMonthKeyFromDate(dateStr?: string): string | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();

  // Match YYYY-MM or YYYY-MM-DD
  const iso = trimmed.match(/^(\d{4})[-/](\d{1,2})/);
  if (iso) {
    const m = parseInt(iso[2], 10);
    if (m >= 1 && m <= 12) return `${iso[1]}-${String(m).padStart(2, '0')}`;
  }

  // Match DD/MM/YYYY
  const br = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (br) {
    const m = parseInt(br[2], 10);
    if (m >= 1 && m <= 12) return `${br[3]}-${String(m).padStart(2, '0')}`;
  }

  // Match MM/YYYY
  const my = trimmed.match(/^(\d{1,2})\/(\d{4})/);
  if (my) {
    const m = parseInt(my[1], 10);
    if (m >= 1 && m <= 12) return `${my[2]}-${String(m).padStart(2, '0')}`;
  }

  // Match Portuguese month name + year (e.g., "Julho/2026" or "Julho 2026")
  const ptIdx = MONTH_NAMES_PT.findIndex((name) =>
    trimmed.toLowerCase().includes(name.toLowerCase())
  );
  if (ptIdx >= 0) {
    const yearMatch = trimmed.match(/(\d{4})/);
    if (yearMatch) {
      return `${yearMatch[1]}-${String(ptIdx + 1).padStart(2, '0')}`;
    }
  }

  return null;
}

export function formatMonthKeyLabel(monthKey: string): string {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey;
  const idx = parseInt(match[2], 10) - 1;
  if (idx >= 0 && idx < 12) {
    return `${MONTH_NAMES_PT[idx]}/${match[1]}`;
  }
  return monthKey;
}

export function getAvailableMonthsFromRecords(
  records: ReportRecord[]
): { key: string; label: string }[] {
  const keys = new Set<string>();
  records.forEach((r) => {
    const k = getMonthKeyFromDate(r.data);
    if (k) keys.add(k);
  });
  return Array.from(keys)
    .sort()
    .map((key) => ({ key, label: formatMonthKeyLabel(key) }));
}

export function getAvailableMonthsFromReport(
  report: GeneratedReport
): { key: string; label: string }[] {
  const keys = new Set<string>();
  (report.charts?.volumeMensal || []).forEach((v) => {
    const k = getMonthKeyFromDate(v.month);
    if (k) keys.add(k);
  });
  if (keys.size === 0) {
    (report.charts?.evolucaoTemporal || []).forEach((d) => {
      const k = getMonthKeyFromDate(d.date);
      if (k) keys.add(k);
    });
  }
  return Array.from(keys)
    .sort()
    .map((key) => ({ key, label: formatMonthKeyLabel(key) }));
}

function formatDateBr(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : isoDate;
}

export function buildSingleMonthReport(
  baseReport: GeneratedReport,
  records: ReportRecord[],
  monthKey: string
): { report: GeneratedReport; records: ReportRecord[] } {
  const filtered = records.filter((r) => getMonthKeyFromDate(r.data) === monthKey);
  if (filtered.length === 0) {
    throw new Error(`Nenhum registro encontrado para ${formatMonthKeyLabel(monthKey)}.`);
  }
  const { metrics, charts } = performCalculations(filtered);
  const insights = generateInsights(metrics);
  const dates = filtered.map((r) => r.data).filter(Boolean).sort();
  const periodStart = dates[0] ? formatDateBr(dates[0]) : baseReport.periodStart;
  const periodEnd = dates[dates.length - 1] ? formatDateBr(dates[dates.length - 1]) : baseReport.periodEnd;
  const monthLabel = formatMonthKeyLabel(monthKey);

  return {
    records: filtered,
    report: {
      ...baseReport,
      name: `${baseReport.name} (${monthLabel})`,
      periodStart,
      periodEnd,
      metrics,
      charts,
      insights,
    },
  };
}

function sanitizeFilePart(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

function autoFitColumns(rows: Record<string, unknown>[], headers: string[]): XLSX.ColInfo[] {
  return headers.map((header) => {
    let maxLen = header.length;
    for (const row of rows) {
      const val = row[header];
      const len = val === null || val === undefined ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 3, 12), 48) };
  });
}

function appendSheet(
  wb: XLSX.WorkBook,
  sheetName: string,
  rows: Record<string, unknown>[],
  headers: string[]
) {
  const safeName = sheetName.slice(0, 31);
  const ws =
    rows.length > 0
      ? XLSX.utils.json_to_sheet(rows, { header: headers })
      : XLSX.utils.aoa_to_sheet([headers]);
  ws['!cols'] = autoFitColumns(rows, headers);
  XLSX.utils.book_append_sheet(wb, ws, safeName);
}

function round(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((Number(val) || 0) * factor) / factor;
}

function parseSortableDate(report: GeneratedReport): number {
  if (report.periodStart) {
    const br = report.periodStart.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (br) return new Date(Number(br[3]), Number(br[2]) - 1, Number(br[1])).getTime();
    const iso = report.periodStart.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).getTime();
  }
  const created = new Date(report.createdAt).getTime();
  return isNaN(created) ? 0 : created;
}

function buildModelsRows(report: GeneratedReport, mesRef?: string): Record<string, unknown>[] {
  const map = new Map<
    string,
    {
      modelo: string;
      qtd: number;
      rma: number | null;
      descarte: number | null;
      reap: number | null;
    }
  >();

  const ensure = (name: string) => {
    const key = name.trim().toLowerCase();
    if (!map.has(key)) {
      map.set(key, { modelo: name.trim(), qtd: 0, rma: null, descarte: null, reap: null });
    }
    return map.get(key)!;
  };

  (report.charts?.top10Modelos || []).forEach((m) => {
    if (!m.name) return;
    ensure(m.name).qtd = m.qtd;
  });
  (report.charts?.top10RmaModelos || []).forEach((m) => {
    if (!m.name) return;
    ensure(m.name).rma = m.percentage;
  });
  (report.charts?.top10DescarteModelos || []).forEach((m) => {
    if (!m.name) return;
    ensure(m.name).descarte = m.percentage;
  });
  (report.charts?.top10ReaproveitamentoModelos || []).forEach((m) => {
    if (!m.name) return;
    ensure(m.name).reap = m.percentage;
  });

  return Array.from(map.values())
    .sort((a, b) => b.qtd - a.qtd)
    .map((m) => {
      const base: Record<string, unknown> = {
        Modelo: m.modelo,
        Quantidade: m.qtd,
        Taxa_RMA_Pct: m.rma ?? 0,
        Taxa_Descarte_Pct: m.descarte ?? 0,
        Taxa_Reaproveitamento_Pct: m.reap ?? 0,
      };
      if (mesRef !== undefined) {
        return { Mes_Referencia: mesRef, ...base };
      }
      return base;
    });
}

function buildReasonRows(
  outros: { name: string; qtd: number }[] = [],
  antenas: { name: string; qtd: number }[] = [],
  mesRef?: string
): Record<string, unknown>[] {
  const combined = [
    ...outros.filter((i) => i.qtd > 0).map((i) => ({ categoria: 'Equipamentos Gerais', motivo: i.name, qtd: i.qtd })),
    ...antenas.filter((i) => i.qtd > 0).map((i) => ({ categoria: 'Antenas e Rádios', motivo: i.name, qtd: i.qtd })),
  ];
  const total = combined.reduce((acc, item) => acc + item.qtd, 0);

  return combined.map((item) => {
    const base: Record<string, unknown> = {
      Categoria: item.categoria,
      Motivo: item.motivo,
      Quantidade: item.qtd,
      Percentual_Pct: total > 0 ? round((item.qtd / total) * 100, 1) : 0,
    };
    if (mesRef !== undefined) {
      return { Mes_Referencia: mesRef, ...base };
    }
    return base;
  });
}

/**
 * Exports a single report to a structured multi-sheet Excel (.xlsx) workbook.
 * Designed for direct import into BI tools, Google Sheets, and indicator meeting decks.
 */
export function exportReportToExcel(
  report: GeneratedReport,
  records?: ReportRecord[] | null
): string {
  const wb = XLSX.utils.book_new();
  const m = report.metrics;
  const c = report.charts;
  const mesRef = formatMonthLabel(report) || `${report.periodStart}_${report.periodEnd}`;

  // 1. Resumo de Indicadores (KPIs numéricos + metadados)
  const resumoRows: Record<string, unknown>[] = [
    { Categoria: 'Identificação', Indicador: 'Nome do Relatório', Valor: report.name, Unidade: '' },
    { Categoria: 'Identificação', Indicador: 'Mês de Referência', Valor: mesRef, Unidade: '' },
    { Categoria: 'Identificação', Indicador: 'Período Inicial', Valor: report.periodStart, Unidade: '' },
    { Categoria: 'Identificação', Indicador: 'Período Final', Valor: report.periodEnd, Unidade: '' },
    { Categoria: 'Identificação', Indicador: 'Gerado em', Valor: new Date(report.createdAt).toLocaleString('pt-BR'), Unidade: '' },
    { Categoria: 'Volume', Indicador: 'Total de Registros', Valor: m.totalRecords, Unidade: 'linhas' },
    { Categoria: 'Volume', Indicador: 'Total de Equipamentos', Valor: m.totalEquipments, Unidade: 'un' },
    { Categoria: 'Volume', Indicador: 'Modelos Distintos', Valor: m.totalModels, Unidade: 'modelos' },
    { Categoria: 'Volume', Indicador: 'Cidades Atendidas', Valor: m.totalCities, Unidade: 'cidades' },
    { Categoria: 'Volume', Indicador: 'Equipes Envolvidas', Valor: m.totalTeams, Unidade: 'equipes' },
    { Categoria: 'Volume', Indicador: 'Dias Úteis', Valor: m.diasUteis, Unidade: 'dias' },
    { Categoria: 'Volume', Indicador: 'Média Diária', Valor: round(m.mediaDiaria, 2), Unidade: 'un/dia' },
    { Categoria: 'Destinos', Indicador: 'Reaproveitados', Valor: m.totalReaproveitados, Unidade: 'un' },
    { Categoria: 'Destinos', Indicador: 'Taxa de Reaproveitamento', Valor: round(m.taxaReaproveitamento, 2), Unidade: '%' },
    { Categoria: 'Destinos', Indicador: 'Descarte / Sucata', Valor: m.totalDescarte, Unidade: 'un' },
    { Categoria: 'Destinos', Indicador: 'Taxa de Descarte', Valor: round(m.taxaDescarte, 2), Unidade: '%' },
    { Categoria: 'Destinos', Indicador: 'RMA', Valor: m.totalRma, Unidade: 'un' },
    { Categoria: 'Destinos', Indicador: 'Taxa de RMA', Valor: round(m.taxaRma, 2), Unidade: '%' },
    { Categoria: 'Destinos', Indicador: 'Venda', Valor: m.totalVenda, Unidade: 'un' },
    { Categoria: 'Destinos', Indicador: 'Taxa de Venda', Valor: round(m.taxaVenda, 2), Unidade: '%' },
    { Categoria: 'Performance', Indicador: 'Resolvidos (Caixa de OS)', Valor: m.resolvidosOS, Unidade: 'un' },
    { Categoria: 'Performance', Indicador: 'Taxa de Resolução OS', Valor: round(m.taxaResolucaoOS, 2), Unidade: '%' },
    { Categoria: 'Performance', Indicador: 'Crescimento Mensal (M/M-1)', Valor: round(m.crescimentoMensal, 2), Unidade: '%' },
    { Categoria: 'Destaques', Indicador: 'Equipe Mais Produtiva', Valor: m.equipeMaisProdutiva || 'N/A', Unidade: `${m.equipeMaisProdutivaQtd || 0} un` },
    { Categoria: 'Destaques', Indicador: 'Responsável Top', Valor: m.responsavelTop || 'N/A', Unidade: `${m.responsavelTopQtd || 0} un` },
    { Categoria: 'Destaques', Indicador: 'Modelo Crítico (Descarte)', Valor: m.modeloCritico || 'N/A', Unidade: `${round(m.modeloCriticoDescarteTaxa, 1)}%` },
    { Categoria: 'Destaques', Indicador: 'Modelo Mais Reaproveitado', Valor: m.modeloMaisReaproveitado || 'N/A', Unidade: `${round(m.modeloMaisReaproveitadoTaxa, 1)}%` },
    { Categoria: 'Destaques', Indicador: 'Cidade Crítica (RMA)', Valor: m.cidadeCritica || 'N/A', Unidade: `${round(m.cidadeCriticaRmaTaxa, 1)}%` },
    { Categoria: 'Risco', Indicador: 'Índice de Risco Operacional', Valor: round(m.indiceRiscoOperacional, 2), Unidade: m.indiceRiscoStatus },
  ];
  appendSheet(wb, 'Resumo_Indicadores', resumoRows, ['Categoria', 'Indicador', 'Valor', 'Unidade']);

  // 2. Destinos Finais
  const destinosRows = (c?.destinoFinal || []).map((d) => ({
    Destino: d.name,
    Quantidade: d.value,
    Percentual_Pct: round(d.percentage, 2),
  }));
  appendSheet(wb, 'Destinos_Finais', destinosRows, ['Destino', 'Quantidade', 'Percentual_Pct']);

  // 3. Origem x Destino
  const origemRows = (c?.origemDestino || []).map((o) => ({
    Origem: o.origem,
    Reaproveitado: o.Reaproveitado,
    Descarte: o.Descarte,
    RMA: o.RMA,
    Venda: o.Venda,
    Total: o.total,
    Taxa_Reaproveitamento_Pct: round(o['%Reap'], 2),
  }));
  appendSheet(wb, 'Origem_x_Destino', origemRows, [
    'Origem', 'Reaproveitado', 'Descarte', 'RMA', 'Venda', 'Total', 'Taxa_Reaproveitamento_Pct',
  ]);

  // 4. Evolução Mensal
  const mensalMap = new Map<string, Record<string, unknown>>();
  (c?.volumeMensal || []).forEach((v) => {
    mensalMap.set(v.month, {
      Mes: v.month,
      Total: v.qtd,
      Reaproveitado: 0,
      Descarte: 0,
      RMA: 0,
      Venda: 0,
    });
  });
  (c?.destinoPorMes || []).forEach((d) => {
    const existing = mensalMap.get(d.month) || {
      Mes: d.month,
      Total: d.Reaproveitado + d.Descarte + d.RMA + d.Venda,
    };
    existing.Reaproveitado = d.Reaproveitado;
    existing.Descarte = d.Descarte;
    existing.RMA = d.RMA;
    existing.Venda = d.Venda;
    mensalMap.set(d.month, existing);
  });
  appendSheet(
    wb,
    'Evolucao_Mensal',
    Array.from(mensalMap.values()),
    ['Mes', 'Total', 'Reaproveitado', 'Descarte', 'RMA', 'Venda']
  );

  // 5. Evolução Diária
  const diariaRows = (c?.evolucaoTemporal || []).map((d) => ({
    Data: d.date,
    Quantidade: d.qtd,
  }));
  appendSheet(wb, 'Evolucao_Diaria', diariaRows, ['Data', 'Quantidade']);

  // 6. Top Modelos
  appendSheet(wb, 'Top_Modelos', buildModelsRows(report), [
    'Modelo', 'Quantidade', 'Taxa_RMA_Pct', 'Taxa_Descarte_Pct', 'Taxa_Reaproveitamento_Pct',
  ]);

  // 7. Motivos de Defeito
  appendSheet(
    wb,
    'Motivos_Defeito',
    buildReasonRows(c?.defeitosOutros, c?.defeitosAntenas),
    ['Categoria', 'Motivo', 'Quantidade', 'Percentual_Pct']
  );

  // 8. Motivos de Descarte
  appendSheet(
    wb,
    'Motivos_Descarte',
    buildReasonRows(c?.descarteOutros, c?.descarteAntenas),
    ['Categoria', 'Motivo', 'Quantidade', 'Percentual_Pct']
  );

  // 9. Desempenho por Cidade
  const cidadesRows = (c?.cidadeDestino || []).map((ci) => ({
    Cidade: ci.cidade,
    Equipamentos: ci.equip,
    Reaproveitado: ci.reap,
    Descarte: ci.descarte,
    RMA: ci.rma,
    Taxa_Resolucao_Pct: round(ci.taxaResol, 2),
  }));
  appendSheet(wb, 'Desempenho_Cidades', cidadesRows, [
    'Cidade', 'Equipamentos', 'Reaproveitado', 'Descarte', 'RMA', 'Taxa_Resolucao_Pct',
  ]);

  // 10. Desempenho por Equipe
  const equipesRows = (c?.equipeDestino || []).map((eq) => ({
    Equipe: eq.equipe,
    Equipamentos: eq.equip,
    Reaproveitado: eq.reap,
    Descarte: eq.descarte,
    RMA: eq.rma,
    Taxa_Resolucao_Pct: round(eq.taxaResol, 2),
  }));
  appendSheet(wb, 'Desempenho_Equipes', equipesRows, [
    'Equipe', 'Equipamentos', 'Reaproveitado', 'Descarte', 'RMA', 'Taxa_Resolucao_Pct',
  ]);

  // 11. Produtividade por Responsável
  const respRows = (c?.produtividadeResponsavel || []).map((r) => ({
    Responsavel: r.responsavel,
    Qtd_OS: r.qtd,
    Qtd_Total: r.qtdTotal,
    Resolvidos_OS: r.resolvidos,
    Taxa_Resolucao_Pct: round(r.taxaResolucao, 2),
  }));
  appendSheet(wb, 'Responsaveis', respRows, [
    'Responsavel', 'Qtd_OS', 'Qtd_Total', 'Resolvidos_OS', 'Taxa_Resolucao_Pct',
  ]);

  // 12. Indicadores Avançados
  const avancadosRows = (c?.indicadoresAvancados || []).map((a) => ({
    Indicador: a.indicador,
    Valor: a.valor,
    Status: a.status,
  }));
  appendSheet(wb, 'Indicadores_Avancados', avancadosRows, ['Indicador', 'Valor', 'Status']);

  // 13. Registros Brutos (quando disponíveis)
  if (records && records.length > 0) {
    const rawRows = records.map((r) => ({
      Data: r.data,
      Responsavel: r.responsavel,
      Modelo: r.modelo,
      Origem: r.origem,
      Destino: r.destino,
      Cidade: r.cidade,
      Equipe: r.equipe,
      Quantidade: r.qtd,
      Defeito: r.defeito || '',
      Motivo_Descarte: r.motivo_descarte || '',
    }));
    appendSheet(wb, 'Registros_Brutos', rawRows, [
      'Data', 'Responsavel', 'Modelo', 'Origem', 'Destino', 'Cidade', 'Equipe', 'Quantidade', 'Defeito', 'Motivo_Descarte',
    ]);
  }

  const fileLabel = sanitizeFilePart(mesRef || report.name || report.id);
  const fileName = `Indicadores_RBT_${fileLabel}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

/**
 * Exports multiple reports consolidated in time-series sheets (1 row per month/report for KPIs).
 * Ideal for feeding external BI dashboards and monthly indicator meetings.
 */
export function exportConsolidatedReportsToExcel(reports: GeneratedReport[]): string {
  const wb = XLSX.utils.book_new();
  const sorted = [...reports].sort((a, b) => parseSortableDate(a) - parseSortableDate(b));

  const resumoMensalRows: Record<string, unknown>[] = [];
  const destinosMensalRows: Record<string, unknown>[] = [];
  const cidadesMensalRows: Record<string, unknown>[] = [];
  const equipesMensalRows: Record<string, unknown>[] = [];
  const modelosMensalRows: Record<string, unknown>[] = [];
  const defeitosMensalRows: Record<string, unknown>[] = [];
  const descartesMensalRows: Record<string, unknown>[] = [];
  const responsaveisMensalRows: Record<string, unknown>[] = [];

  sorted.forEach((report) => {
    const mesRef = formatMonthLabel(report) || report.periodStart || report.name;
    const m = report.metrics;
    const c = report.charts;

    resumoMensalRows.push({
      Mes_Referencia: mesRef,
      Relatorio: report.name,
      Periodo_Inicio: report.periodStart,
      Periodo_Fim: report.periodEnd,
      Total_Equipamentos: m.totalEquipments,
      Total_Registros: m.totalRecords,
      Modelos_Distintos: m.totalModels,
      Cidades: m.totalCities,
      Equipes: m.totalTeams,
      Reaproveitados: m.totalReaproveitados,
      Taxa_Reaproveitamento_Pct: round(m.taxaReaproveitamento, 2),
      Descarte: m.totalDescarte,
      Taxa_Descarte_Pct: round(m.taxaDescarte, 2),
      RMA: m.totalRma,
      Taxa_RMA_Pct: round(m.taxaRma, 2),
      Venda: m.totalVenda,
      Taxa_Venda_Pct: round(m.taxaVenda, 2),
      Resolvidos_OS: m.resolvidosOS,
      Taxa_Resolucao_OS_Pct: round(m.taxaResolucaoOS, 2),
      Media_Diaria: round(m.mediaDiaria, 2),
      Dias_Uteis: m.diasUteis,
      Equipe_Mais_Produtiva: m.equipeMaisProdutiva || '',
      Responsavel_Top: m.responsavelTop || '',
      Modelo_Critico: m.modeloCritico || '',
      Cidade_Critica: m.cidadeCritica || '',
      Indice_Risco: round(m.indiceRiscoOperacional, 2),
      Status_Risco: m.indiceRiscoStatus,
    });

    (c?.destinoFinal || []).forEach((d) => {
      destinosMensalRows.push({
        Mes_Referencia: mesRef,
        Destino: d.name,
        Quantidade: d.value,
        Percentual_Pct: round(d.percentage, 2),
      });
    });

    (c?.cidadeDestino || []).forEach((ci) => {
      cidadesMensalRows.push({
        Mes_Referencia: mesRef,
        Cidade: ci.cidade,
        Equipamentos: ci.equip,
        Reaproveitado: ci.reap,
        Descarte: ci.descarte,
        RMA: ci.rma,
        Taxa_Resolucao_Pct: round(ci.taxaResol, 2),
      });
    });

    (c?.equipeDestino || []).forEach((eq) => {
      equipesMensalRows.push({
        Mes_Referencia: mesRef,
        Equipe: eq.equipe,
        Equipamentos: eq.equip,
        Reaproveitado: eq.reap,
        Descarte: eq.descarte,
        RMA: eq.rma,
        Taxa_Resolucao_Pct: round(eq.taxaResol, 2),
      });
    });

    modelosMensalRows.push(...buildModelsRows(report, mesRef));
    defeitosMensalRows.push(...buildReasonRows(c?.defeitosOutros, c?.defeitosAntenas, mesRef));
    descartesMensalRows.push(...buildReasonRows(c?.descarteOutros, c?.descarteAntenas, mesRef));

    (c?.produtividadeResponsavel || []).forEach((r) => {
      responsaveisMensalRows.push({
        Mes_Referencia: mesRef,
        Responsavel: r.responsavel,
        Qtd_OS: r.qtd,
        Qtd_Total: r.qtdTotal,
        Resolvidos_OS: r.resolvidos,
        Taxa_Resolucao_Pct: round(r.taxaResolucao, 2),
      });
    });
  });

  appendSheet(wb, 'Resumo_Mensal', resumoMensalRows, [
    'Mes_Referencia', 'Relatorio', 'Periodo_Inicio', 'Periodo_Fim',
    'Total_Equipamentos', 'Total_Registros', 'Modelos_Distintos', 'Cidades', 'Equipes',
    'Reaproveitados', 'Taxa_Reaproveitamento_Pct', 'Descarte', 'Taxa_Descarte_Pct',
    'RMA', 'Taxa_RMA_Pct', 'Venda', 'Taxa_Venda_Pct',
    'Resolvidos_OS', 'Taxa_Resolucao_OS_Pct', 'Media_Diaria', 'Dias_Uteis',
    'Equipe_Mais_Produtiva', 'Responsavel_Top', 'Modelo_Critico', 'Cidade_Critica',
    'Indice_Risco', 'Status_Risco',
  ]);
  appendSheet(wb, 'Destinos_Mensal', destinosMensalRows, ['Mes_Referencia', 'Destino', 'Quantidade', 'Percentual_Pct']);
  appendSheet(wb, 'Cidades_Mensal', cidadesMensalRows, ['Mes_Referencia', 'Cidade', 'Equipamentos', 'Reaproveitado', 'Descarte', 'RMA', 'Taxa_Resolucao_Pct']);
  appendSheet(wb, 'Equipes_Mensal', equipesMensalRows, ['Mes_Referencia', 'Equipe', 'Equipamentos', 'Reaproveitado', 'Descarte', 'RMA', 'Taxa_Resolucao_Pct']);
  appendSheet(wb, 'Modelos_Mensal', modelosMensalRows, ['Mes_Referencia', 'Modelo', 'Quantidade', 'Taxa_RMA_Pct', 'Taxa_Descarte_Pct', 'Taxa_Reaproveitamento_Pct']);
  appendSheet(wb, 'Defeitos_Mensal', defeitosMensalRows, ['Mes_Referencia', 'Categoria', 'Motivo', 'Quantidade', 'Percentual_Pct']);
  appendSheet(wb, 'Descartes_Mensal', descartesMensalRows, ['Mes_Referencia', 'Categoria', 'Motivo', 'Quantidade', 'Percentual_Pct']);
  appendSheet(wb, 'Responsaveis_Mensal', responsaveisMensalRows, ['Mes_Referencia', 'Responsavel', 'Qtd_OS', 'Qtd_Total', 'Resolvidos_OS', 'Taxa_Resolucao_Pct']);

  const today = new Date().toISOString().slice(0, 10);
  const fileName = `Indicadores_RBT_Consolidado_${today}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

/**
 * Exports a side-by-side comparison between Report A and Report B into an Excel (.xlsx) workbook.
 */
export function exportComparisonToExcel(
  reportA: GeneratedReport,
  reportB: GeneratedReport
): string {
  const wb = XLSX.utils.book_new();
  const labelA = formatMonthLabel(reportA) || reportA.periodStart || 'A';
  const labelB = formatMonthLabel(reportB) || reportB.periodStart || 'B';
  const mA = reportA.metrics;
  const mB = reportB.metrics;

  const colA = `Relatorio_A_${labelA}`;
  const colB = `Relatorio_B_${labelB}`;

  const kpiRow = (indicador: string, a: number, b: number, unidade: string) => ({
    Indicador: indicador,
    [colA]: round(a, 2),
    [colB]: round(b, 2),
    Diferenca: round(b - a, 2),
    Variacao_Pct: a !== 0 ? round(((b - a) / Math.abs(a)) * 100, 1) : 0,
    Unidade: unidade,
  });

  const kpiRows = [
    kpiRow('Volume Total de Equipamentos', mA.totalEquipments, mB.totalEquipments, 'un'),
    kpiRow('Reaproveitados', mA.totalReaproveitados, mB.totalReaproveitados, 'un'),
    kpiRow('Taxa de Reaproveitamento', mA.taxaReaproveitamento, mB.taxaReaproveitamento, '%'),
    kpiRow('Resolvidos (Caixa OS)', mA.resolvidosOS, mB.resolvidosOS, 'un'),
    kpiRow('Taxa de Resolução OS', mA.taxaResolucaoOS, mB.taxaResolucaoOS, '%'),
    kpiRow('Descarte / Sucata', mA.totalDescarte, mB.totalDescarte, 'un'),
    kpiRow('Taxa de Descarte', mA.taxaDescarte, mB.taxaDescarte, '%'),
    kpiRow('RMA', mA.totalRma, mB.totalRma, 'un'),
    kpiRow('Taxa de RMA', mA.taxaRma, mB.taxaRma, '%'),
    kpiRow('Venda', mA.totalVenda, mB.totalVenda, 'un'),
    kpiRow('Taxa de Venda', mA.taxaVenda, mB.taxaVenda, '%'),
    kpiRow('Média Diária', mA.mediaDiaria, mB.mediaDiaria, 'un/dia'),
    kpiRow('Dias Úteis', mA.diasUteis, mB.diasUteis, 'dias'),
    kpiRow('Índice de Risco', mA.indiceRiscoOperacional, mB.indiceRiscoOperacional, 'pts'),
  ];
  appendSheet(wb, 'Comparativo_KPIs', kpiRows, ['Indicador', colA, colB, 'Diferenca', 'Variacao_Pct', 'Unidade']);

  // Destinos Finais
  const destinosRows = [
    { Destino: 'Reaproveitado', [colA]: mA.totalReaproveitados, [colB]: mB.totalReaproveitados, Diferenca: mB.totalReaproveitados - mA.totalReaproveitados },
    { Destino: 'Descarte', [colA]: mA.totalDescarte, [colB]: mB.totalDescarte, Diferenca: mB.totalDescarte - mA.totalDescarte },
    { Destino: 'RMA', [colA]: mA.totalRma, [colB]: mB.totalRma, Diferenca: mB.totalRma - mA.totalRma },
    { Destino: 'Venda', [colA]: mA.totalVenda, [colB]: mB.totalVenda, Diferenca: mB.totalVenda - mA.totalVenda },
  ];
  appendSheet(wb, 'Destinos_Finais', destinosRows, ['Destino', colA, colB, 'Diferenca']);

  // Helper to align keyed quantity maps
  const alignCounts = (
    listA: { name: string; qtd: number }[],
    listB: { name: string; qtd: number }[],
    labelKey: string
  ) => {
    const mapA = new Map<string, { name: string; qtd: number }>();
    listA.forEach((i) => {
      if (!i.name || i.qtd <= 0) return;
      const k = i.name.trim().toLowerCase();
      const prev = mapA.get(k);
      mapA.set(k, { name: prev?.name || i.name, qtd: (prev?.qtd || 0) + i.qtd });
    });
    const mapB = new Map<string, { name: string; qtd: number }>();
    listB.forEach((i) => {
      if (!i.name || i.qtd <= 0) return;
      const k = i.name.trim().toLowerCase();
      const prev = mapB.get(k);
      mapB.set(k, { name: prev?.name || i.name, qtd: (prev?.qtd || 0) + i.qtd });
    });
    const keys = new Set([...mapA.keys(), ...mapB.keys()]);
    return Array.from(keys)
      .map((k) => {
        const a = mapA.get(k)?.qtd || 0;
        const b = mapB.get(k)?.qtd || 0;
        const name = mapA.get(k)?.name || mapB.get(k)?.name || k;
        return { [labelKey]: name, [colA]: a, [colB]: b, Diferenca: b - a };
      })
      .sort((x, y) => Number(y[colA]) + Number(y[colB]) - (Number(x[colA]) + Number(x[colB])));
  };

  // Modelos
  const modelosRows = alignCounts(reportA.charts?.top10Modelos || [], reportB.charts?.top10Modelos || [], 'Modelo');
  appendSheet(wb, 'Modelos', modelosRows, ['Modelo', colA, colB, 'Diferenca']);

  // Defeitos
  const defeitosRows = alignCounts(
    [...(reportA.charts?.defeitosOutros || []), ...(reportA.charts?.defeitosAntenas || [])],
    [...(reportB.charts?.defeitosOutros || []), ...(reportB.charts?.defeitosAntenas || [])],
    'Motivo_Defeito'
  );
  appendSheet(wb, 'Motivos_Defeito', defeitosRows, ['Motivo_Defeito', colA, colB, 'Diferenca']);

  // Descartes
  const descartesRows = alignCounts(
    [...(reportA.charts?.descarteOutros || []), ...(reportA.charts?.descarteAntenas || [])],
    [...(reportB.charts?.descarteOutros || []), ...(reportB.charts?.descarteAntenas || [])],
    'Motivo_Descarte'
  );
  appendSheet(wb, 'Motivos_Descarte', descartesRows, ['Motivo_Descarte', colA, colB, 'Diferenca']);

  // Cidades
  const cidA = new Map((reportA.charts?.cidadeDestino || []).map((i) => [i.cidade.trim().toLowerCase(), i]));
  const cidB = new Map((reportB.charts?.cidadeDestino || []).map((i) => [i.cidade.trim().toLowerCase(), i]));
  const cidKeys = new Set([...cidA.keys(), ...cidB.keys()]);
  const cidadesRows = Array.from(cidKeys)
    .map((k) => {
      const a = cidA.get(k);
      const b = cidB.get(k);
      return {
        Cidade: a?.cidade || b?.cidade || k,
        Equip_A: a?.equip || 0,
        Taxa_Resol_A_Pct: a ? round(a.taxaResol, 2) : 0,
        Equip_B: b?.equip || 0,
        Taxa_Resol_B_Pct: b ? round(b.taxaResol, 2) : 0,
        Diferenca_Equip: (b?.equip || 0) - (a?.equip || 0),
      };
    })
    .sort((x, y) => y.Equip_A + y.Equip_B - (x.Equip_A + x.Equip_B));
  appendSheet(wb, 'Cidades', cidadesRows, [
    'Cidade', 'Equip_A', 'Taxa_Resol_A_Pct', 'Equip_B', 'Taxa_Resol_B_Pct', 'Diferenca_Equip',
  ]);

  // Equipes
  const eqFilter = (name?: string) => {
    const t = (name || '').trim().toLowerCase();
    return t !== '' && t !== 'não informado' && t !== 'nao informado';
  };
  const eqA = new Map(
    (reportA.charts?.equipeDestino || []).filter((i) => eqFilter(i.equipe)).map((i) => [i.equipe.trim().toLowerCase(), i])
  );
  const eqB = new Map(
    (reportB.charts?.equipeDestino || []).filter((i) => eqFilter(i.equipe)).map((i) => [i.equipe.trim().toLowerCase(), i])
  );
  const eqKeys = new Set([...eqA.keys(), ...eqB.keys()]);
  const equipesRows = Array.from(eqKeys)
    .map((k) => {
      const a = eqA.get(k);
      const b = eqB.get(k);
      return {
        Equipe: a?.equipe || b?.equipe || k,
        Equip_A: a?.equip || 0,
        Taxa_Resol_A_Pct: a ? round(a.taxaResol, 2) : 0,
        Equip_B: b?.equip || 0,
        Taxa_Resol_B_Pct: b ? round(b.taxaResol, 2) : 0,
        Diferenca_Equip: (b?.equip || 0) - (a?.equip || 0),
      };
    })
    .sort((x, y) => y.Equip_A + y.Equip_B - (x.Equip_A + x.Equip_B));
  appendSheet(wb, 'Equipes', equipesRows, [
    'Equipe', 'Equip_A', 'Taxa_Resol_A_Pct', 'Equip_B', 'Taxa_Resol_B_Pct', 'Diferenca_Equip',
  ]);

  const fileName = `Comparacao_RBT_${sanitizeFilePart(labelA)}_vs_${sanitizeFilePart(labelB)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

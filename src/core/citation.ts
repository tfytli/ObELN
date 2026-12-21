import {
  CitationTemplateSettings,
  EquipmentItem,
  ExperimentItem,
  Language,
  ReagentItem,
} from "../types";
import { normalizeRrid } from "./vendors";

function cleanPunctuation(text: string): string {
  return text
    .replace(/\(\s*,\s*/g, "(")
    .replace(/,\s*\)/g, ")")
    .replace(/(?:,\s*){2,}/g, ", ")
    .replace(/;\s*\)/g, ")")
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^,\s*|\s*,\s*$/g, "")
    .trim();
}

export function formatReagentCitation(
  reagent: ReagentItem,
  settings: CitationTemplateSettings,
  presetOverride?: "compact" | "full" | "antibody_detail",
  actualDilution?: string
): string {
  const preset = presetOverride ?? settings.defaultPreset;
  let template = settings.compactTemplate;
  if (preset === "full") {
    template = settings.fullTemplate;
  } else if (preset === "antibody_detail") {
    template = settings.antibodyTemplate;
  }

  const rrid = normalizeRrid(reagent.rrid);
  const rridSuffix = rrid ? `, ${rrid}` : "";
  const countryPart = reagent.country ? `, ${reagent.country}` : "";

  const hostParts: string[] = [];
  if (reagent.hostSpecies) hostParts.push(reagent.hostSpecies);
  if (reagent.clonality) {
    const c = reagent.clonality.toLowerCase();
    if (c.includes("mono") || c.includes("单")) hostParts.push("mAb");
    else if (c.includes("poly") || c.includes("多")) hostParts.push("pAb");
    else hostParts.push(reagent.clonality);
  }
  if (reagent.cloneId) hostParts.push(`Clone ${reagent.cloneId}`);
  const hostClonality = hostParts.length > 0 ? `${hostParts.join(" ")}, ` : "";

  const dilution = (actualDilution || reagent.recommendedDilution || "").trim();
  const dilutionSuffix = dilution ? `; ${dilution}` : "";

  const raw = template
    .replace(/\{name\}/g, reagent.title || "")
    .replace(/\{vendor\}/g, reagent.vendor || "")
    .replace(/\{city\}/g, reagent.city || "")
    .replace(/\{country\}/g, reagent.country || "")
    .replace(/\{country_part\}/g, countryPart)
    .replace(/\{cat_no\}/g, reagent.catNo || "")
    .replace(/\{lot_no\}/g, reagent.lotNo || "")
    .replace(/\{rrid\}/g, rrid)
    .replace(/\{rrid_suffix\}/g, rridSuffix)
    .replace(/\{host_species\}/g, reagent.hostSpecies || "")
    .replace(/\{clonality\}/g, reagent.clonality || "")
    .replace(/\{clone_id\}/g, reagent.cloneId || "")
    .replace(/\{host_clonality\}/g, hostClonality)
    .replace(/\{dilution\}/g, dilution)
    .replace(/\{dilution_suffix\}/g, dilutionSuffix);

  return cleanPunctuation(raw);
}

export function formatEquipmentCitation(
  eqp: EquipmentItem,
  settings: CitationTemplateSettings
): string {
  const tpl = settings.equipmentTemplate || "{model} ({manufacturer}, {city}, {country})";
  const modelOrName = eqp.model ? `${eqp.title} (${eqp.model})` : eqp.title;
  const raw = tpl
    .replace(/\{name\}/g, eqp.title || "")
    .replace(/\{model\}/g, eqp.model || eqp.title || "")
    .replace(/\{model_or_name\}/g, modelOrName)
    .replace(/\{manufacturer\}/g, eqp.manufacturer || "")
    .replace(/\{city\}/g, eqp.city || "")
    .replace(/\{country\}/g, eqp.country || "");
  return cleanPunctuation(raw);
}

export interface CompiledMethodsResult {
  antibodies: Array<{ item: ReagentItem; dilutionsUsed: string[]; citation: string }>;
  generalReagents: Array<{ item: ReagentItem; usages: string[]; citation: string }>;
  equipments: Array<{ item: EquipmentItem; citation: string }>;
  bracketListText: string;
  proseEn: string;
  proseZh: string;
  keyResourcesMarkdown: string;
  keyResourcesTsv: string;
}

export function compileMethodsBundle(params: {
  experiments: ExperimentItem[];
  experimentDilutions: Map<string, Map<string, string>>; // expPath -> Map<itemBasename, amount>
  allReagents: ReagentItem[];
  allEquipment: EquipmentItem[];
  settings: CitationTemplateSettings;
  lang: Language;
}): CompiledMethodsResult {
  const reagentMap = new Map<string, ReagentItem>();
  for (const r of params.allReagents) {
    reagentMap.set(r.basename, r);
    reagentMap.set(r.title, r);
  }
  const eqpMap = new Map<string, EquipmentItem>();
  for (const e of params.allEquipment) {
    eqpMap.set(e.basename, e);
    eqpMap.set(e.title, e);
  }

  const usedReagentNames = new Map<string, Set<string>>(); // basename -> dilutions/usages
  const usedEquipmentNames = new Set<string>();

  for (const exp of params.experiments) {
    const expTableMap = params.experimentDilutions.get(exp.filePath);
    for (const rTarget of exp.reagents) {
      const rItem = reagentMap.get(rTarget);
      const key = rItem ? rItem.basename : rTarget;
      if (!usedReagentNames.has(key)) {
        usedReagentNames.set(key, new Set());
      }
      const recorded = expTableMap?.get(rTarget) || (rItem ? expTableMap?.get(rItem.basename) : "");
      if (recorded) {
        usedReagentNames.get(key)!.add(recorded);
      }
    }
    for (const eTarget of exp.equipments) {
      const eItem = eqpMap.get(eTarget);
      usedEquipmentNames.add(eItem ? eItem.basename : eTarget);
    }
  }

  const antibodies: CompiledMethodsResult["antibodies"] = [];
  const generalReagents: CompiledMethodsResult["generalReagents"] = [];
  const equipments: CompiledMethodsResult["equipments"] = [];

  for (const [key, usageSet] of usedReagentNames.entries()) {
    const rItem = reagentMap.get(key);
    if (!rItem) continue;
    const usages = Array.from(usageSet);
    const mergedUsage = usages.join("; ") || rItem.recommendedDilution;
    if (rItem.subtype === "antibody") {
      antibodies.push({
        item: rItem,
        dilutionsUsed: usages,
        citation: formatReagentCitation(rItem, params.settings, "antibody_detail", mergedUsage),
      });
    } else {
      generalReagents.push({
        item: rItem,
        usages,
        citation: `${rItem.title} (${formatReagentCitation(rItem, params.settings, "compact")})`,
      });
    }
  }

  for (const key of usedEquipmentNames) {
    const eItem = eqpMap.get(key);
    if (!eItem) continue;
    equipments.push({
      item: eItem,
      citation: `${eItem.title} (${formatEquipmentCitation(eItem, params.settings)})`,
    });
  }

  // 1. Bracket list
  const listSections: string[] = [];
  if (antibodies.length > 0) {
    listSections.push(
      params.lang === "en" ? "### Antibodies" : "### 抗体 (Antibodies)",
      ...antibodies.map((a) => `- ${a.citation}`),
      ""
    );
  }
  if (generalReagents.length > 0) {
    listSections.push(
      params.lang === "en" ? "### Reagents & Kits" : "### 通用试剂与试剂盒 (Reagents & Kits)",
      ...generalReagents.map((r) => `- ${r.citation}`),
      ""
    );
  }
  if (equipments.length > 0) {
    listSections.push(
      params.lang === "en" ? "### Equipment & Instruments" : "### 仪器设备 (Equipment)",
      ...equipments.map((e) => `- ${formatEquipmentCitation(e.item, params.settings)} — ${e.item.title}`),
      ""
    );
  }
  const bracketListText = listSections.join("\n").trim();

  // 2. Academic English Prose
  const enSentences: string[] = [];
  if (generalReagents.length > 0) {
    const items = generalReagents.map(
      (r) => `${r.item.title} (${formatReagentCitation(r.item, params.settings, "full")})`
    );
    enSentences.push(`Chemical reagents and commercial kits were obtained as follows: ${items.join("; ")}.`);
  }
  if (antibodies.length > 0) {
    const abItems = antibodies.map((a) => a.citation);
    enSentences.push(`The following antibodies were used in this study: ${abItems.join("; ")}.`);
  }
  if (equipments.length > 0) {
    const eqItems = equipments.map((e) => {
      const loc = [e.item.manufacturer, e.item.city, e.item.country].filter(Boolean).join(", ");
      const modelPart = e.item.model ? ` (Model ${e.item.model}${loc ? `, ${loc}` : ""})` : loc ? ` (${loc})` : "";
      return `${e.item.title}${modelPart}`;
    });
    enSentences.push(`Major experimental instruments included: ${eqItems.join("; ")}.`);
  }
  const proseEn = enSentences.join("\n\n");

  // 3. Academic Chinese Prose
  const zhSentences: string[] = [];
  if (generalReagents.length > 0) {
    const items = generalReagents.map(
      (r) => `${r.item.title}（${formatReagentCitation(r.item, params.settings, "compact")}）`
    );
    zhSentences.push(`主要实验试剂与试剂盒来源如下：${items.join("；")}。`);
  }
  if (antibodies.length > 0) {
    const abItems = antibodies.map((a) => a.citation);
    zhSentences.push(`实验所用抗体及工作条件如下：${abItems.join("；")}。`);
  }
  if (equipments.length > 0) {
    const eqItems = equipments.map((e) => {
      const loc = [e.item.manufacturer, e.item.city, e.item.country].filter(Boolean).join(", ");
      const modelStr = e.item.model ? `${e.item.model}${loc ? `, ${loc}` : ""}` : loc;
      return `${e.item.title}${modelStr ? `（${modelStr}）` : ""}`;
    });
    zhSentences.push(`主要实验仪器设备包括：${eqItems.join("；")}。`);
  }
  const proseZh = zhSentences.join("\n\n");

  // 4. Key Resources Table (STAR Methods style: Markdown & Word/Excel TSV)
  const krtRows: Array<[string, string, string, string]> = [];
  for (const a of antibodies) {
    const r = a.item;
    const source = [r.vendor, r.city, r.country].filter(Boolean).join(", ") || "—";
    const idParts: string[] = [];
    if (r.catNo) idParts.push(`Cat# ${r.catNo}`);
    if (r.rrid) idParts.push(normalizeRrid(r.rrid));
    if (r.cloneId) idParts.push(`Clone: ${r.cloneId}`);
    const extraParts: string[] = [];
    if (r.hostSpecies) extraParts.push(`Host: ${r.hostSpecies}`);
    const dil = a.dilutionsUsed.join("; ") || r.recommendedDilution;
    if (dil) extraParts.push(`Dilution: ${dil}`);
    krtRows.push([
      `Antibody: ${r.title}`,
      source,
      idParts.join("; ") || "—",
      extraParts.join("; ") || "—",
    ]);
  }
  for (const g of generalReagents) {
    const r = g.item;
    const source = [r.vendor, r.city, r.country].filter(Boolean).join(", ") || "—";
    const idParts: string[] = [];
    if (r.catNo) idParts.push(`Cat# ${r.catNo}`);
    if (r.casNo) idParts.push(`CAS: ${r.casNo}`);
    if (r.rrid) idParts.push(normalizeRrid(r.rrid));
    krtRows.push([
      `Reagent/Kit: ${r.title}`,
      source,
      idParts.join("; ") || "—",
      g.usages.join("; ") || r.spec || "—",
    ]);
  }
  for (const eq of equipments) {
    const e = eq.item;
    const source = [e.manufacturer, e.city, e.country].filter(Boolean).join(", ") || "—";
    krtRows.push([
      `Equipment: ${e.title}`,
      source,
      e.model ? `Model: ${e.model}` : e.id || "—",
      e.category || "—",
    ]);
  }

  const mdLines = [
    "| REAGENT or RESOURCE | SOURCE | IDENTIFIER | ADDITIONAL INFORMATION |",
    "| :--- | :--- | :--- | :--- |",
    ...krtRows.map(
      (cols) =>
        `| ${cols.map((c) => c.replace(/\|/g, "\\|")).join(" | ")} |`
    ),
  ];
  const tsvLines = [
    ["REAGENT or RESOURCE", "SOURCE", "IDENTIFIER", "ADDITIONAL INFORMATION"].join("\t"),
    ...krtRows.map((cols) => cols.map((c) => c.replace(/\t|\r?\n/g, " ")).join("\t")),
  ];

  return {
    antibodies,
    generalReagents,
    equipments,
    bracketListText,
    proseEn,
    proseZh,
    keyResourcesMarkdown: mdLines.join("\n"),
    keyResourcesTsv: tsvLines.join("\n"),
  };
}

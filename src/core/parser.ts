import {
  AnyElnItem,
  ElnBaseItem,
  EquipmentItem,
  EquipmentStatus,
  ExperimentItem,
  ExperimentOutcome,
  ExperimentStatus,
  ProjectItem,
  ProjectStatus,
  ProtocolItem,
  ReagentItem,
  ReagentSubtype,
  SampleItem,
  StockStatus,
} from "../types";
import { normalizeRrid } from "./vendors";

export function extractWikiTarget(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  const match = trimmed.match(/^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]$/);
  if (match) {
    const inner = match[1].trim();
    const slashIdx = inner.lastIndexOf("/");
    return slashIdx >= 0 ? inner.slice(slashIdx + 1) : inner;
  }
  return trimmed.replace(/^\[\[/, "").replace(/\]\]$/, "").trim();
}

export function extractWikiPath(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  const match = trimmed.match(/^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]$/);
  if (match) {
    return match[1].trim();
  }
  return trimmed;
}

export function toWikiLink(target: string, alias?: string): string {
  const clean = extractWikiTarget(target) || target.trim();
  if (!clean) return "";
  if (alias && alias.trim() && alias.trim() !== clean) {
    return `[[${clean}|${alias.trim()}]]`;
  }
  return `[[${clean}]]`;
}

export function parseStringArray(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
      .filter(Boolean);
  }
  if (typeof raw === "string") {
    return raw
      .split(/[,，;]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export function parseWikiLinkArray(raw: unknown): string[] {
  return parseStringArray(raw).map(extractWikiTarget).filter(Boolean);
}

function asString(val: unknown, fallback = ""): string {
  if (val === null || val === undefined) return fallback;
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  return String(val).trim();
}

function asBool(val: unknown, fallback = false): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    return val.toLowerCase() === "true" || val === "1";
  }
  return fallback;
}

export function parseFrontmatterItem(
  filePath: string,
  fileName: string,
  basename: string,
  fm: Record<string, unknown> | null | undefined
): AnyElnItem | null {
  if (!fm || typeof fm !== "object") return null;
  const elnType = asString(fm.eln_type);
  if (
    elnType !== "project" &&
    elnType !== "experiment" &&
    elnType !== "equipment" &&
    elnType !== "protocol" &&
    elnType !== "reagent" &&
    elnType !== "sample"
  ) {
    return null;
  }

  const base: ElnBaseItem = {
    filePath,
    fileName,
    basename,
    elnType,
    id: asString(fm.id),
    title: asString(fm.title || fm.name, basename),
    tags: parseStringArray(fm.tags),
    rawFrontmatter: { ...fm },
  };

  switch (elnType) {
    case "project": {
      const statusRaw = asString(fm.status, "active") as ProjectStatus;
      const validStatuses: ProjectStatus[] = ["active", "paused", "completed", "archived"];
      const item: ProjectItem = {
        ...base,
        elnType: "project",
        status: validStatuses.includes(statusRaw) ? statusRaw : "active",
        lead: asString(fm.lead),
        startDate: asString(fm.start_date),
        stages: parseStringArray(fm.stages),
        description: asString(fm.description),
      };
      return item;
    }

    case "experiment": {
      const statusRaw = asString(fm.status, "in_progress") as ExperimentStatus;
      const validStatuses: ExperimentStatus[] = [
        "planned",
        "in_progress",
        "analyzing",
        "completed",
      ];
      const outcomeRaw = asString(fm.outcome, "pending") as ExperimentOutcome;
      const validOutcomes: ExperimentOutcome[] = ["pending", "expected", "unexpected"];

      const item: ExperimentItem = {
        ...base,
        elnType: "experiment",
        date: asString(fm.date),
        project: extractWikiTarget(fm.project),
        stage: asString(fm.stage),
        status: validStatuses.includes(statusRaw) ? statusRaw : "in_progress",
        outcome: validOutcomes.includes(outcomeRaw) ? outcomeRaw : "pending",
        locked: asBool(fm.locked, false),
        completedAt: asString(fm.completed_at),
        revisedAt: asString(fm.revised_at),
        parentExperiment: extractWikiTarget(fm.parent_experiment),
        equipments: parseWikiLinkArray(fm.equipments),
        protocols: parseWikiLinkArray(fm.protocols),
        reagents: parseWikiLinkArray(fm.reagents),
        samples: parseWikiLinkArray(fm.samples),
        outputSamples: parseWikiLinkArray(fm.output_samples),
      };
      return item;
    }

    case "equipment": {
      const statusRaw = asString(fm.status, "normal") as EquipmentStatus;
      const validStatuses: EquipmentStatus[] = ["normal", "maintenance", "offline"];
      const item: EquipmentItem = {
        ...base,
        elnType: "equipment",
        category: asString(fm.category),
        manufacturer: asString(fm.manufacturer),
        city: asString(fm.city),
        country: asString(fm.country),
        model: asString(fm.model),
        serialNo: asString(fm.serial_no),
        productUrl: asString(fm.product_url),
        datasheetFile: extractWikiPath(fm.datasheet_file),
        location: asString(fm.location),
        status: validStatuses.includes(statusRaw) ? statusRaw : "normal",
      };
      return item;
    }

    case "protocol": {
      const item: ProtocolItem = {
        ...base,
        elnType: "protocol",
        category: asString(fm.category),
        duration: asString(fm.duration),
        updatedAt: asString(fm.updated_at),
      };
      return item;
    }

    case "reagent": {
      const subtypeRaw = asString(fm.subtype, "general") as ReagentSubtype;
      const stockRaw = asString(fm.stock_status, "sufficient") as StockStatus;
      const validStocks: StockStatus[] = ["sufficient", "low", "empty"];
      const item: ReagentItem = {
        ...base,
        elnType: "reagent",
        subtype: subtypeRaw === "antibody" ? "antibody" : "general",
        category: asString(fm.category),
        vendor: asString(fm.vendor),
        city: asString(fm.city),
        country: asString(fm.country),
        catNo: asString(fm.cat_no),
        lotNo: asString(fm.lot_no),
        casNo: asString(fm.cas_no),
        rrid: normalizeRrid(asString(fm.rrid)),
        productUrl: asString(fm.product_url),
        datasheetFile: extractWikiPath(fm.datasheet_file),
        hostSpecies: asString(fm.host_species),
        clonality: asString(fm.clonality),
        cloneId: asString(fm.clone_id),
        reactivity: parseStringArray(fm.reactivity),
        applications: parseStringArray(fm.applications),
        recommendedDilution: asString(fm.recommended_dilution),
        spec: asString(fm.spec),
        storageTemp: asString(fm.storage_temp),
        location: asString(fm.location),
        expiryDate: asString(fm.expiry_date),
        stockStatus: validStocks.includes(stockRaw) ? stockRaw : "sufficient",
      };
      return item;
    }

    case "sample": {
      const stockRaw = asString(fm.stock_status, "sufficient") as StockStatus;
      const validStocks: StockStatus[] = ["sufficient", "low", "empty"];
      const item: SampleItem = {
        ...base,
        elnType: "sample",
        sampleType: asString(fm.sample_type),
        sourceExperiment: extractWikiTarget(fm.source_experiment),
        parentSamples: parseWikiLinkArray(fm.parent_samples),
        createdDate: asString(fm.created_date),
        spec: asString(fm.spec),
        storageTemp: asString(fm.storage_temp),
        location: asString(fm.location),
        expiryDate: asString(fm.expiry_date),
        stockStatus: validStocks.includes(stockRaw) ? stockRaw : "sufficient",
      };
      return item;
    }
  }
}

export function extractBodyWithoutFrontmatter(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return normalized.trim();
  }
  const endIdx = normalized.indexOf("\n---\n", 4);
  if (endIdx === -1) {
    return normalized.trim();
  }
  return normalized.slice(endIdx + 5).trim();
}

export function getExpiryAlertState(
  expiryDate: string,
  warningDays: number,
  todayIso?: string
): { state: "ok" | "expiring" | "expired"; daysLeft: number | null } {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate.trim())) {
    return { state: "ok", daysLeft: null };
  }
  const baseDateStr = todayIso ?? new Date().toISOString().slice(0, 10);
  const todayMs = Date.parse(`${baseDateStr}T00:00:00Z`);
  const expMs = Date.parse(`${expiryDate.trim()}T00:00:00Z`);
  if (Number.isNaN(todayMs) || Number.isNaN(expMs)) {
    return { state: "ok", daysLeft: null };
  }
  const daysLeft = Math.floor((expMs - todayMs) / (1000 * 60 * 60 * 24));
  if (daysLeft < 0) {
    return { state: "expired", daysLeft };
  }
  if (daysLeft <= warningDays) {
    return { state: "expiring", daysLeft };
  }
  return { state: "ok", daysLeft };
}

export function generateNextId(existingIds: string[], prefix: string): string {
  const cleanPrefix = prefix.trim().replace(/-+$/, "");
  const regex = new RegExp(`^${cleanPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d+)$`, "i");
  let maxNum = 0;
  for (const id of existingIds) {
    const match = id.trim().match(regex);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!Number.isNaN(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  const next = String(maxNum + 1).padStart(3, "0");
  return `${cleanPrefix}-${next}`;
}

export function sanitizeFileName(name: string): string {
  return name
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

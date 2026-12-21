import { Language, MaterialTableEntry } from "../types";
import { t } from "../i18n";
import { extractWikiTarget, toWikiLink } from "./parser";

function escapeTableCell(val: string): string {
  return val.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim() || "—";
}

function getMaterialsTableHeader(lang: Language): string[] {
  if (lang === "en") {
    return [
      "| Type | Item | Lot / Model Snapshot | Dosage / Params | Notes |",
      "| :--- | :--- | :--- | :--- | :--- |",
    ];
  }
  return [
    "| 类型 | 名称 | 批号 / 型号快照 | 本次用量 / 参数 | 备注 |",
    "| :--- | :--- | :--- | :--- | :--- |",
  ];
}

function findSectionRange(
  lines: string[],
  candidateHeadings: string[]
): { headingIdx: number; sectionEndIdx: number } | null {
  const normalizedCandidates = candidateHeadings.map((h) => h.trim().toLowerCase());
  let headingIdx = -1;
  let headingLevel = 2;

  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^(#{1,4})\s+(.+?)\s*$/);
    if (match) {
      const titleText = match[2].trim().toLowerCase();
      if (normalizedCandidates.some((c) => titleText === c || titleText.includes(c))) {
        headingIdx = i;
        headingLevel = match[1].length;
        break;
      }
    }
  }

  if (headingIdx === -1) return null;

  let sectionEndIdx = lines.length;
  for (let i = headingIdx + 1; i < lines.length; i++) {
    const match = lines[i].match(/^(#{1,4})\s+/);
    if (match && match[1].length <= headingLevel) {
      sectionEndIdx = i;
      break;
    }
  }
  return { headingIdx, sectionEndIdx };
}

export function appendRowsToMaterialsTable(
  markdown: string,
  entries: MaterialTableEntry[],
  lang: Language
): string {
  if (entries.length === 0) return markdown;

  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const newRows = entries.map((e) => {
    const link = toWikiLink(e.wikiTarget, e.displayName);
    return `| ${escapeTableCell(e.categoryLabel)} | ${escapeTableCell(link)} | ${escapeTableCell(
      e.snapshotInfo
    )} | ${escapeTableCell(e.amountOrParam)} | ${escapeTableCell(e.note)} |`;
  });

  const section = findSectionRange(lines, [
    t("zh", "materialsSectionHeading"),
    t("en", "materialsSectionHeading"),
  ]);

  if (!section) {
    const heading = `## ${t(lang, "materialsSectionHeading")}`;
    const tableBlock = ["", heading, "", ...getMaterialsTableHeader(lang), ...newRows, ""];
    // Insert right after frontmatter if present
    let insertIdx = 0;
    if (lines[0] === "---") {
      const fmEnd = lines.indexOf("---", 1);
      if (fmEnd !== -1) insertIdx = fmEnd + 1;
    }
    lines.splice(insertIdx, 0, ...tableBlock);
    return lines.join("\n");
  }

  // Look for existing markdown table inside section
  let lastTableRowIdx = -1;
  let placeholderRowIdx = -1;
  for (let i = section.headingIdx + 1; i < section.sectionEndIdx; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      lastTableRowIdx = i;
      // Check if it's an empty placeholder row like | — | — | — | — | — |
      const cells = trimmed
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      if (
        cells.length >= 2 &&
        cells.every((c) => c === "—" || c === "-" || c === "" || c.includes("待添加"))
      ) {
        placeholderRowIdx = i;
      }
    }
  }

  if (lastTableRowIdx !== -1) {
    if (placeholderRowIdx !== -1) {
      lines.splice(placeholderRowIdx, 1, ...newRows);
    } else {
      lines.splice(lastTableRowIdx + 1, 0, ...newRows);
    }
  } else {
    lines.splice(
      section.headingIdx + 1,
      0,
      "",
      ...getMaterialsTableHeader(lang),
      ...newRows
    );
  }

  return lines.join("\n");
}

export function insertProtocolIntoExperiment(
  markdown: string,
  protocolBasename: string,
  protocolId: string,
  protocolBody: string,
  mode: "snapshot" | "embed",
  lang: Language,
  dateStr: string
): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const section = findSectionRange(lines, [
    t("zh", "stepsSectionHeading"),
    t("en", "stepsSectionHeading"),
  ]);

  const blockLines: string[] = [];
  if (mode === "embed") {
    blockLines.push(
      `### ${lang === "en" ? "Protocol" : "步骤"}: [[${protocolBasename}]]`,
      `![[${protocolBasename}]]`,
      ""
    );
  } else {
    const quoteBanner =
      lang === "en"
        ? `> [!quote] Snapshot from [[${protocolBasename}]] (${protocolId || "SOP"} · ${dateStr}) — Editing the shared protocol will not alter this historical record.`
        : `> [!quote] 引用自标准步骤 [[${protocolBasename}]]（${protocolId || "SOP"} · 快照日期：${dateStr}）— 日后修改公共步骤库不会篡改本实验历史记录`;
    blockLines.push(
      `### ${lang === "en" ? "Protocol" : "实验步骤"}：[[${protocolBasename}]]`,
      quoteBanner,
      "",
      protocolBody.trim() || (lang === "en" ? "- [ ] Step 1" : "- [ ] 步骤 1"),
      ""
    );
  }

  if (!section) {
    lines.push("", `## ${t(lang, "stepsSectionHeading")}`, "", ...blockLines);
    return lines.join("\n");
  }

  // Insert at end of steps section (before next ## heading), trimming trailing blank lines cleanly
  let insertAt = section.sectionEndIdx;
  while (insertAt > section.headingIdx + 1 && lines[insertAt - 1].trim() === "") {
    insertAt--;
  }
  lines.splice(insertAt, 0, "", ...blockLines);
  return lines.join("\n");
}

export function appendBulletToSection(
  markdown: string,
  candidateHeadings: string[],
  defaultHeading: string,
  bulletLine: string
): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const section = findSectionRange(lines, candidateHeadings);

  if (!section) {
    lines.push("", `## ${defaultHeading}`, "", bulletLine);
    return lines.join("\n");
  }

  // Check if section has an HTML placeholder comment or empty dash
  let insertAt = section.sectionEndIdx;
  while (insertAt > section.headingIdx + 1 && lines[insertAt - 1].trim() === "") {
    insertAt--;
  }
  lines.splice(insertAt, 0, bulletLine);
  return lines.join("\n");
}

export function extractUsedDilutionsFromExperimentBody(markdown: string): Map<string, string> {
  const result = new Map<string, string>();
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) continue;
    if (trimmed.includes("---")) continue;
    // Split on unescaped pipe
    const cells = trimmed
      .slice(1, -1)
      .split(/(?<!\\)\|/)
      .map((c) => c.replace(/\\\|/g, "|").trim());
    if (cells.length < 4) continue;
    const itemCell = cells[1];
    const amountCell = cells[3];
    if (!itemCell.includes("[[")) continue;
    const wikiMatch = itemCell.match(/\[\[[^\]]+\]\]/);
    if (!wikiMatch) continue;
    const target = extractWikiTarget(wikiMatch[0]);
    if (target && amountCell && amountCell !== "—" && amountCell !== "-") {
      result.set(target, amountCell);
    }
  }
  return result;
}

const PROJECT_PROGRESS_HEADINGS = ["课题进展", "Project Progress"];

export function extractProjectProgress(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const section = findSectionRange(lines, PROJECT_PROGRESS_HEADINGS);
  if (!section) return "";

  const bodyLines = lines.slice(section.headingIdx + 1, section.sectionEndIdx);
  // Trim leading and trailing blank lines
  while (bodyLines.length > 0 && bodyLines[0].trim() === "") {
    bodyLines.shift();
  }
  while (bodyLines.length > 0 && bodyLines[bodyLines.length - 1].trim() === "") {
    bodyLines.pop();
  }

  const joined = bodyLines.join("\n");
  // Treat single HTML placeholder comment as empty
  if (/^<!--[\s\S]*-->$/.test(joined.trim())) {
    return "";
  }
  return joined;
}

export function updateProjectProgressSection(
  markdown: string,
  progressText: string,
  lang: Language
): string {
  const normalizedMd = markdown.replace(/\r\n/g, "\n");
  const lines = normalizedMd.split("\n");
  const section = findSectionRange(lines, PROJECT_PROGRESS_HEADINGS);
  const cleanedText = progressText.replace(/\r\n/g, "\n").replace(/\s+$/, "");
  const newBodyLines = cleanedText ? cleanedText.split("\n") : [];

  if (!section) {
    // Trim trailing blank lines before appending new section
    while (lines.length > 0 && lines[lines.length - 1].trim() === "") {
      lines.pop();
    }
    const heading = `## ${t(lang, "projectProgressHeading")}`;
    if (newBodyLines.length > 0) {
      lines.push("", heading, "", ...newBodyLines, "");
    } else {
      lines.push("", heading, "");
    }
    return lines.join("\n");
  }

  const hasFollowingSection = section.sectionEndIdx < lines.length;
  const replacement: string[] = [];
  if (newBodyLines.length > 0) {
    replacement.push("", ...newBodyLines, "");
  } else {
    replacement.push("");
  }
  // Ensure clean separation if there is another heading right after
  if (!hasFollowingSection && replacement[replacement.length - 1] !== "") {
    replacement.push("");
  }

  lines.splice(
    section.headingIdx + 1,
    section.sectionEndIdx - (section.headingIdx + 1),
    ...replacement
  );
  return lines.join("\n");
}

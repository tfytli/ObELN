import {
  Editor,
  EditorPosition,
  EditorSuggest,
  EditorSuggestContext,
  EditorSuggestTriggerInfo,
  Notice,
  TFile,
} from "obsidian";
import type ObElnPlugin from "../main";
import { AnyElnItem, MaterialTableEntry } from "../types";
import { appendRowsToMaterialsTable } from "../core/markdownSync";

export class ObElnInlineSuggest extends EditorSuggest<AnyElnItem> {
  private plugin: ObElnPlugin;

  constructor(plugin: ObElnPlugin) {
    super(plugin.app);
    this.plugin = plugin;
  }

  onTrigger(
    cursor: EditorPosition,
    editor: Editor,
    file: TFile | null
  ): EditorSuggestTriggerInfo | null {
    if (!this.plugin.settings.enableInlineTrigger || !file) return null;
    const item = this.plugin.indexer.getItemForFile(file);
    if (!item || item.elnType !== "experiment" || item.locked) return null;

    const trigger = this.plugin.settings.inlineTriggerChar || "@";
    const line = editor.getLine(cursor.line).slice(0, cursor.ch);
    const idx = line.lastIndexOf(trigger);
    if (idx === -1) return null;
    // Must be at start of line or preceded by whitespace
    if (idx > 0 && !/\s/.test(line[idx - 1])) return null;

    const query = line.slice(idx + trigger.length);
    if (query.includes("]") || query.includes("\n")) return null;

    return {
      start: { line: cursor.line, ch: idx },
      end: cursor,
      query,
    };
  }

  getSuggestions(context: EditorSuggestContext): AnyElnItem[] {
    const q = context.query.trim().toLowerCase();
    const candidates: AnyElnItem[] = [
      ...this.plugin.indexer.getReagents(),
      ...this.plugin.indexer.getSamples(),
      ...this.plugin.indexer.getEquipment(),
      ...this.plugin.indexer.getProtocols(),
    ];

    if (!q) return candidates.slice(0, 20);
    return candidates
      .filter((it) => {
        const extra =
          it.elnType === "reagent"
            ? `${it.vendor} ${it.catNo} ${it.rrid} ${it.applications.join(" ")}`
            : it.elnType === "equipment"
            ? `${it.manufacturer} ${it.model}`
            : "";
        return `${it.title} ${it.id} ${extra}`.toLowerCase().includes(q);
      })
      .slice(0, 20);
  }

  renderSuggestion(item: AnyElnItem, el: HTMLElement): void {
    const lang = this.plugin.settings.language;
    const row = el.createDiv({ cls: "obeln-suggest-item" });
    const badgeMap: Record<string, string> = {
      reagent:
        item.elnType === "reagent" && item.subtype === "antibody"
          ? lang === "en"
            ? "Antibody"
            : "抗体"
          : lang === "en"
          ? "Reagent"
          : "试剂",
      sample: lang === "en" ? "Sample" : "样本",
      equipment: lang === "en" ? "Equipment" : "设备",
      protocol: lang === "en" ? "Protocol" : "步骤",
    };
    const top = row.createDiv({ cls: "obeln-suggest-top" });
    top.createSpan({ cls: `obeln-badge obeln-badge-${item.elnType}`, text: badgeMap[item.elnType] || item.elnType });
    top.createSpan({ text: item.title });

    if (item.elnType === "reagent") {
      const sub = [
        item.vendor,
        item.catNo ? `#${item.catNo}` : "",
        item.recommendedDilution ? `Rec: ${item.recommendedDilution}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      if (sub) row.createDiv({ cls: "obeln-suggest-sub", text: sub });
    }
  }

  async selectSuggestion(item: AnyElnItem): Promise<void> {
    if (!this.context) return;
    const { editor, start, end, file } = this.context;
    const lang = this.plugin.settings.language;

    const wikiLink = `[[${item.basename}]]`;
    editor.replaceRange(wikiLink, start, end);

    if (!file) return;

    if (item.elnType === "protocol") {
      await this.plugin.indexer.syncExperimentFrontmatterArray(file, "protocols", [item.basename]);
      return;
    }

    if (
      item.elnType === "equipment" ||
      item.elnType === "reagent" ||
      item.elnType === "sample"
    ) {
      const fieldMap = {
        equipment: "equipments",
        reagent: "reagents",
        sample: "samples",
      } as const;

      const entry: MaterialTableEntry = {
        categoryLabel:
          item.elnType === "equipment"
            ? lang === "en"
              ? "Equipment"
              : "设备"
            : item.elnType === "sample"
            ? lang === "en"
              ? "Sample"
              : "输入样本"
            : item.subtype === "antibody"
            ? lang === "en"
              ? "Antibody"
              : "抗体"
            : lang === "en"
            ? "Reagent"
            : "试剂",
        itemKind: item.elnType,
        wikiTarget: item.basename,
        displayName: item.title,
        snapshotInfo:
          item.elnType === "reagent"
            ? [item.vendor, item.catNo ? `#${item.catNo}` : "", item.lotNo ? `Lot#${item.lotNo}` : ""]
                .filter(Boolean)
                .join(" · ")
            : item.elnType === "equipment"
            ? item.model || item.id
            : item.spec || item.id,
        amountOrParam:
          item.elnType === "reagent" && item.subtype === "antibody"
            ? item.recommendedDilution
            : "",
        note: "",
      };

      const updated = appendRowsToMaterialsTable(editor.getValue(), [entry], lang);
      await this.plugin.app.vault.modify(file, updated);
      await this.plugin.indexer.syncExperimentFrontmatterArray(file, fieldMap[item.elnType], [
        item.basename,
      ]);
      new Notice(
        lang === "en"
          ? `Linked [[${item.basename}]] & synced to materials table`
          : `已插入 [[${item.basename}]] 并自动同步至材料清单与 YAML`
      );
    }
  }
}

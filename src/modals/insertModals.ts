import { App, Editor, Modal, Notice, normalizePath, Setting, TFile } from "obsidian";
import type ObElnPlugin from "../main";
import {
  EquipmentItem,
  MaterialTableEntry,
  ProtocolItem,
  ReagentItem,
  SampleItem,
  StockStatus,
} from "../types";
import {
  appendBulletToSection,
  appendRowsToMaterialsTable,
  insertProtocolIntoExperiment,
} from "../core/markdownSync";
import { extractBodyWithoutFrontmatter, sanitizeFileName } from "../core/parser";
import { t } from "../i18n";
import {
  CreateEquipmentModal,
  CreateProtocolModal,
  CreateReagentModal,
  CreateSampleModal,
} from "./createModals";

type SelectableResource = EquipmentItem | ReagentItem | SampleItem;

interface StagedSelection {
  item: SelectableResource;
  amountOrParam: string;
  note: string;
  newStockStatus?: StockStatus;
}

function buildSnapshotText(item: SelectableResource): string {
  if (item.elnType === "equipment") {
    return [item.model, item.serialNo].filter(Boolean).join(" · ") || item.id || "—";
  }
  if (item.elnType === "reagent") {
    const parts: string[] = [];
    if (item.vendor || item.catNo) {
      parts.push([item.vendor, item.catNo ? `#${item.catNo}` : ""].filter(Boolean).join(" "));
    }
    if (item.lotNo) parts.push(`Lot#${item.lotNo}`);
    if (item.subtype === "antibody" && item.rrid) parts.push(item.rrid);
    return parts.join(" · ") || item.spec || "—";
  }
  return [item.sampleType, item.spec].filter(Boolean).join(" · ") || item.id || "—";
}

export class InsertResourceModal extends Modal {
  private plugin: ObElnPlugin;
  private experimentFile: TFile;
  private mode: "equipment" | "reagent_sample";
  private editor?: Editor;

  constructor(
    app: App,
    plugin: ObElnPlugin,
    experimentFile: TFile,
    mode: "equipment" | "reagent_sample",
    editor?: Editor
  ) {
    super(app);
    this.plugin = plugin;
    this.experimentFile = experimentFile;
    this.mode = mode;
    this.editor = editor;
  }

  onOpen(): void {
    const { contentEl } = this;
    const lang = this.plugin.settings.language;
    contentEl.empty();
    contentEl.addClass("obeln-modal", "obeln-modal-wide");

    let query = "";
    let typeFilter: "all" | "antibody" | "general" | "sample" = "all";
    let appFilter = "";
    let insertInlineAtCursor = Boolean(this.editor);
    const staged = new Map<string, StagedSelection>();

    contentEl.createEl("h2", {
      text:
        this.mode === "equipment"
          ? lang === "en"
            ? "Insert Equipment into Experiment"
            : "在当前实验记录中插入设备"
          : lang === "en"
          ? "Insert Reagents, Antibodies & Samples"
          : "在当前实验记录中插入试剂、抗体或样本",
    });

    // Search & filter bar
    const filterRow = contentEl.createDiv({ cls: "obeln-filter-bar" });
    const searchInput = filterRow.createEl("input", {
      type: "text",
      cls: "obeln-search-input",
      placeholder: t(lang, "searchPlaceholder"),
    });

    if (this.mode === "reagent_sample") {
      const typeSelect = filterRow.createEl("select", { cls: "dropdown" });
      typeSelect.createEl("option", { value: "all", text: t(lang, "filterAllTypes") });
      typeSelect.createEl("option", { value: "antibody", text: `🧬 ${t(lang, "subtypeAntibody")}` });
      typeSelect.createEl("option", { value: "general", text: `🧪 ${t(lang, "subtypeGeneral")}` });
      typeSelect.createEl("option", { value: "sample", text: `🧫 ${t(lang, "sampleLabel")}` });
      typeSelect.onchange = () => {
        typeFilter = typeSelect.value as typeof typeFilter;
        renderList();
      };

      const appSelect = filterRow.createEl("select", { cls: "dropdown" });
      appSelect.createEl("option", { value: "", text: t(lang, "filterAllApps") });
      for (const ap of ["WB", "FC", "IHC", "IF", "IP", "ChIP", "ELISA"]) {
        appSelect.createEl("option", { value: ap, text: ap });
      }
      appSelect.onchange = () => {
        appFilter = appSelect.value;
        renderList();
      };
    }

    // Quick-create bar
    const quickBar = contentEl.createDiv({ cls: "obeln-quickcreate-bar" });
    quickBar.createSpan({
      cls: "obeln-muted",
      text:
        lang === "en"
          ? "Can't find an item in the library?"
          : "库中还没有刚拆封的新试剂/抗体/设备？",
    });
    if (this.mode === "equipment") {
      const btn = quickBar.createEl("button", {
        cls: "obeln-quickcreate-btn",
        text: lang === "en" ? "+ Quick-Create Equipment" : "+ 新建设备并直接选入",
      });
      btn.onclick = () => {
        new CreateEquipmentModal(this.app, this.plugin, {
          initialName: query,
          onCreated: (createdFile) => {
            setTimeout(() => {
              const item = this.plugin.indexer.getItemForFile(createdFile);
              if (item && item.elnType === "equipment") {
                staged.set(item.filePath, { item, amountOrParam: "", note: "" });
              }
              renderList();
              renderStaged();
            }, 150);
          },
        }).open();
      };
    } else {
      const abBtn = quickBar.createEl("button", {
        cls: "obeln-quickcreate-btn",
        text: lang === "en" ? "+ New Antibody/Reagent" : "+ 新建抗体/试剂并选入",
      });
      abBtn.onclick = () => {
        new CreateReagentModal(this.app, this.plugin, {
          initialName: query,
          initialSubtype: typeFilter === "general" ? "general" : "antibody",
          onCreated: (createdFile) => {
            setTimeout(() => {
              const item = this.plugin.indexer.getItemForFile(createdFile);
              if (item && item.elnType === "reagent") {
                staged.set(item.filePath, {
                  item,
                  amountOrParam: item.recommendedDilution || "",
                  note: "",
                });
              }
              renderList();
              renderStaged();
            }, 150);
          },
        }).open();
      };

      const smpBtn = quickBar.createEl("button", {
        cls: "obeln-quickcreate-btn",
        text: lang === "en" ? "+ New Sample" : "+ 新建样本并选入",
      });
      smpBtn.onclick = () => {
        new CreateSampleModal(this.app, this.plugin, {
          initialName: query,
          onCreated: (createdFile) => {
            setTimeout(() => {
              const item = this.plugin.indexer.getItemForFile(createdFile);
              if (item && item.elnType === "sample") {
                staged.set(item.filePath, { item, amountOrParam: "", note: "" });
              }
              renderList();
              renderStaged();
            }, 150);
          },
        }).open();
      };
    }

    const listContainer = contentEl.createDiv({ cls: "obeln-candidate-list" });
    const stagedContainer = contentEl.createDiv({ cls: "obeln-staged-container" });

    const getCandidates = (): SelectableResource[] => {
      let pool: SelectableResource[] =
        this.mode === "equipment"
          ? this.plugin.indexer.getEquipment()
          : [...this.plugin.indexer.getReagents(), ...this.plugin.indexer.getSamples()];

      if (this.mode === "reagent_sample" && typeFilter !== "all") {
        pool = pool.filter((item) => {
          if (typeFilter === "sample") return item.elnType === "sample";
          if (item.elnType !== "reagent") return false;
          return item.subtype === typeFilter;
        });
      }

      if (appFilter) {
        pool = pool.filter(
          (item) =>
            item.elnType === "reagent" &&
            item.applications.some((a) => a.toUpperCase() === appFilter.toUpperCase())
        );
      }

      const q = query.trim().toLowerCase();
      if (q) {
        pool = pool.filter((item) => {
          const hay = [
            item.title,
            item.id,
            item.elnType === "equipment" ? `${item.manufacturer} ${item.model}` : "",
            item.elnType === "reagent"
              ? `${item.vendor} ${item.catNo} ${item.lotNo} ${item.rrid} ${item.hostSpecies} ${item.applications.join(" ")}`
              : "",
            item.elnType === "sample" ? `${item.sampleType} ${item.spec}` : "",
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(q);
        });
      }
      return pool;
    };

    const renderList = () => {
      listContainer.empty();
      const candidates = getCandidates();
      if (candidates.length === 0) {
        listContainer.createDiv({
          cls: "obeln-empty-hint",
          text:
            lang === "en"
              ? "No matching items. Use the Quick-Create button above to add it right now!"
              : "未检索到匹配条目，可点击上方按钮即输即建并直接插入！",
        });
        return;
      }

      for (const item of candidates) {
        const isChecked = staged.has(item.filePath);
        const row = listContainer.createDiv({
          cls: `obeln-candidate-row ${isChecked ? "is-selected" : ""}`,
        });
        const cb = row.createEl("input", { type: "checkbox" });
        cb.checked = isChecked;

        const info = row.createDiv({ cls: "obeln-candidate-info" });
        const titleLine = info.createDiv({ cls: "obeln-candidate-title" });
        const badgeText =
          item.elnType === "equipment"
            ? lang === "en"
              ? "Equipment"
              : "设备"
            : item.elnType === "sample"
            ? lang === "en"
              ? "Sample"
              : "样本"
            : item.subtype === "antibody"
            ? lang === "en"
              ? "Antibody"
              : "抗体"
            : lang === "en"
            ? "Reagent"
            : "试剂";
        titleLine.createSpan({ cls: `obeln-badge obeln-badge-${item.elnType}`, text: badgeText });
        titleLine.createSpan({ text: item.title });

        const metaParts: string[] = [];
        if (item.elnType === "equipment") {
          if (item.manufacturer || item.model) {
            metaParts.push([item.manufacturer, item.model].filter(Boolean).join(" · "));
          }
          if (item.location) metaParts.push(item.location);
        } else if (item.elnType === "reagent") {
          if (item.vendor || item.catNo) {
            metaParts.push([item.vendor, item.catNo ? `Cat#${item.catNo}` : ""].filter(Boolean).join(" "));
          }
          if (item.lotNo) metaParts.push(`Lot#${item.lotNo}`);
          if (item.subtype === "antibody") {
            if (item.hostSpecies) metaParts.push(`Host: ${item.hostSpecies}`);
            if (item.applications.length > 0) metaParts.push(`Apps: ${item.applications.join("/")}`);
            if (item.recommendedDilution) metaParts.push(`Rec: ${item.recommendedDilution}`);
            if (item.rrid) metaParts.push(item.rrid);
          }
        } else if (item.elnType === "sample") {
          if (item.sampleType) metaParts.push(item.sampleType);
          if (item.spec) metaParts.push(item.spec);
          if (item.location) metaParts.push(item.location);
        }

        if (metaParts.length > 0) {
          info.createDiv({ cls: "obeln-candidate-meta", text: metaParts.join("  |  ") });
        }

        row.onclick = (ev) => {
          if (ev.target !== cb) cb.checked = !cb.checked;
          if (cb.checked) {
            const defaultAmount =
              item.elnType === "reagent" && item.subtype === "antibody"
                ? item.recommendedDilution
                : "";
            staged.set(item.filePath, {
              item,
              amountOrParam: defaultAmount,
              note: "",
            });
          } else {
            staged.delete(item.filePath);
          }
          row.toggleClass("is-selected", cb.checked);
          renderStaged();
        };
      }
    };

    const renderStaged = () => {
      stagedContainer.empty();
      if (staged.size === 0) return;

      stagedContainer.createEl("div", {
        cls: "obeln-panel-subtitle",
        text:
          lang === "en"
            ? `Selected (${staged.size}) — Enter Dosage / Dilution / Run Parameters`
            : `已选条目 (${staged.size}) — 填写本次用量 / 稀释比 / 运行参数`,
      });

      for (const [key, sel] of staged.entries()) {
        const card = stagedContainer.createDiv({ cls: "obeln-staged-card" });
        const header = card.createDiv({ cls: "obeln-staged-header" });
        header.createEl("strong", { text: sel.item.title });
        if (sel.item.elnType === "reagent" && sel.item.subtype === "antibody") {
          const hintParts = [
            sel.item.hostSpecies ? `Host: ${sel.item.hostSpecies}` : "",
            sel.item.reactivity.length ? `Reactivity: ${sel.item.reactivity.join(",")}` : "",
            sel.item.recommendedDilution ? `推荐: ${sel.item.recommendedDilution}` : "",
          ].filter(Boolean);
          if (hintParts.length > 0) {
            header.createSpan({ cls: "obeln-ab-ref-hint", text: hintParts.join(" · ") });
          }
        }
        const rmBtn = header.createEl("button", { cls: "obeln-mini-btn", text: "✕" });
        rmBtn.onclick = () => {
          staged.delete(key);
          renderList();
          renderStaged();
        };

        const inputs = card.createDiv({ cls: "obeln-staged-inputs" });
        const amtInput = inputs.createEl("input", {
          type: "text",
          placeholder:
            sel.item.elnType === "equipment"
              ? lang === "en"
                ? "Run parameters (e.g., 300 mA, 90 min)"
                : "运行参数（如：300 mA 恒流 90 min）"
              : lang === "en"
              ? "Dosage / Dilution (e.g., WB 1:2000 or 5 μL)"
              : "本次用量 / 稀释比（如：WB 1:2000 或 5 μL）",
        });
        amtInput.value = sel.amountOrParam;
        amtInput.oninput = () => (sel.amountOrParam = amtInput.value);

        const noteInput = inputs.createEl("input", {
          type: "text",
          placeholder: lang === "en" ? "Notes (optional)" : "当次实验备注（可选）",
        });
        noteInput.value = sel.note;
        noteInput.oninput = () => (sel.note = noteInput.value);

        if (sel.item.elnType === "reagent" || sel.item.elnType === "sample") {
          const stockSelect = inputs.createEl("select", { cls: "dropdown" });
          stockSelect.createEl("option", {
            value: "",
            text: lang === "en" ? "Keep stock status" : "库存状态保持不变",
          });
          stockSelect.createEl("option", {
            value: "low",
            text: lang === "en" ? "Mark as Low Stock" : "顺手标为：库存偏低",
          });
          stockSelect.createEl("option", {
            value: "empty",
            text: lang === "en" ? "Mark as Empty" : "顺手标为：已耗尽",
          });
          stockSelect.onchange = () => {
            sel.newStockStatus = (stockSelect.value || undefined) as StockStatus | undefined;
          };
        }
      }
    };

    searchInput.oninput = () => {
      query = searchInput.value;
      renderList();
    };

    renderList();

    if (this.editor) {
      new Setting(contentEl)
        .setName(
          lang === "en"
            ? "Also insert inline [[WikiLink]] at current cursor"
            : "同时在当前正文光标处插入行内双链"
        )
        .addToggle((tg) =>
          tg.setValue(insertInlineAtCursor).onChange((v) => (insertInlineAtCursor = v))
        );
    }

    const footer = contentEl.createDiv({ cls: "obeln-modal-footer" });
    footer.createEl("button", { text: lang === "en" ? "Cancel" : "取消" }).onclick = () =>
      this.close();
    const insertBtn = footer.createEl("button", {
      cls: "mod-cta",
      text: lang === "en" ? "Insert Selected" : "插入所选条目",
    });

    insertBtn.onclick = async () => {
      if (staged.size === 0) {
        new Notice(lang === "en" ? "Please select at least one item." : "请至少勾选一个条目");
        return;
      }

      const eqTargets: string[] = [];
      const rgTargets: string[] = [];
      const smpTargets: string[] = [];
      const tableEntries: MaterialTableEntry[] = [];
      const inlineSnippets: string[] = [];

      for (const sel of staged.values()) {
        const it = sel.item;
        let categoryLabel = "";
        if (it.elnType === "equipment") {
          eqTargets.push(it.basename);
          categoryLabel = lang === "en" ? "Equipment" : "设备";
        } else if (it.elnType === "reagent") {
          rgTargets.push(it.basename);
          categoryLabel =
            it.subtype === "antibody"
              ? lang === "en"
                ? "Antibody"
                : "抗体"
              : lang === "en"
              ? "Reagent"
              : "试剂";
        } else {
          smpTargets.push(it.basename);
          categoryLabel = lang === "en" ? "Sample" : "输入样本";
        }

        tableEntries.push({
          categoryLabel,
          itemKind: it.elnType,
          wikiTarget: it.basename,
          displayName: it.title,
          snapshotInfo: buildSnapshotText(it),
          amountOrParam: sel.amountOrParam,
          note: sel.note,
        });

        inlineSnippets.push(
          `[[${it.basename}]]${sel.amountOrParam ? ` (${sel.amountOrParam})` : ""}`
        );

        // Optional stock status quick-update
        if (sel.newStockStatus && (it.elnType === "reagent" || it.elnType === "sample")) {
          const itemFile = this.app.vault.getAbstractFileByPath(it.filePath);
          if (itemFile instanceof TFile) {
            await this.app.fileManager.processFrontMatter(itemFile, (fm) => {
              fm.stock_status = sel.newStockStatus;
            });
          }
        }
      }

      // If inline cursor insertion happens BEFORE modifying file via vault, collect cursor position or insert first
      if (this.editor && insertInlineAtCursor) {
        this.editor.replaceSelection(inlineSnippets.join(", "));
      }

      // Wait briefly if editor flushed, then update markdown table & frontmatter cleanly
      const currentMd = this.editor ? this.editor.getValue() : await this.app.vault.read(this.experimentFile);
      const updatedMd = appendRowsToMaterialsTable(currentMd, tableEntries, lang);
      await this.app.vault.modify(this.experimentFile, updatedMd);

      await this.plugin.indexer.syncExperimentFrontmatterArray(
        this.experimentFile,
        "equipments",
        eqTargets
      );
      await this.plugin.indexer.syncExperimentFrontmatterArray(
        this.experimentFile,
        "reagents",
        rgTargets
      );
      await this.plugin.indexer.syncExperimentFrontmatterArray(
        this.experimentFile,
        "samples",
        smpTargets
      );

      new Notice(
        lang === "en"
          ? `Inserted ${staged.size} item(s) and synced YAML & snapshot table!`
          : `已插入 ${staged.size} 个条目，自动固化批号快照并同步 YAML 双链！`
      );
      this.close();
    };
  }
}

export class InsertProtocolModal extends Modal {
  private plugin: ObElnPlugin;
  private experimentFile: TFile;

  constructor(app: App, plugin: ObElnPlugin, experimentFile: TFile) {
    super(app);
    this.plugin = plugin;
    this.experimentFile = experimentFile;
  }

  onOpen(): void {
    const { contentEl } = this;
    const lang = this.plugin.settings.language;
    contentEl.empty();
    contentEl.addClass("obeln-modal", "obeln-modal-wide");

    let query = "";
    let selectedProtocol: ProtocolItem | null = null;
    let insertMode: "snapshot" | "embed" = "snapshot";

    contentEl.createEl("h2", {
      text:
        lang === "en"
          ? "Insert Protocol (SOP) into Experiment"
          : "在实验记录中插入标准步骤 (SOP)",
    });

    const topBar = contentEl.createDiv({ cls: "obeln-filter-bar" });
    const searchInput = topBar.createEl("input", {
      type: "text",
      cls: "obeln-search-input",
      placeholder: lang === "en" ? "Search protocols..." : "搜索步骤名称或分类...",
    });
    const newBtn = topBar.createEl("button", {
      cls: "obeln-quickcreate-btn",
      text: lang === "en" ? "+ Quick-Create SOP" : "+ 新建标准步骤",
    });
    newBtn.onclick = () => {
      new CreateProtocolModal(this.app, this.plugin, {
        initialName: query,
        onCreated: (created) => {
          setTimeout(() => {
            const p = this.plugin.indexer.getItemForFile(created);
            if (p && p.elnType === "protocol") {
              selectedProtocol = p;
            }
            renderList();
            void renderPreview();
          }, 150);
        },
      }).open();
    };

    const listEl = contentEl.createDiv({ cls: "obeln-candidate-list" });
    const previewEl = contentEl.createDiv({ cls: "obeln-protocol-preview" });

    const renderList = () => {
      listEl.empty();
      const protocols = this.plugin.indexer.getProtocols().filter((p) => {
        const q = query.trim().toLowerCase();
        if (!q) return true;
        return `${p.title} ${p.category} ${p.id}`.toLowerCase().includes(q);
      });

      if (protocols.length === 0) {
        listEl.createDiv({
          cls: "obeln-empty-hint",
          text:
            lang === "en"
              ? "No protocols found. Click '+ Quick-Create SOP' above!"
              : "暂无匹配标准步骤，可点击上方「+ 新建标准步骤」立即录入！",
        });
        return;
      }

      if (!selectedProtocol) selectedProtocol = protocols[0];

      for (const p of protocols) {
        const isSel = selectedProtocol?.filePath === p.filePath;
        const row = listEl.createDiv({
          cls: `obeln-candidate-row ${isSel ? "is-selected" : ""}`,
        });
        const info = row.createDiv({ cls: "obeln-candidate-info" });
        info.createDiv({ cls: "obeln-candidate-title", text: `${p.id ? p.id + " · " : ""}${p.title}` });
        if (p.category || p.duration) {
          info.createDiv({
            cls: "obeln-candidate-meta",
            text: [p.category, p.duration].filter(Boolean).join(" · "),
          });
        }
        row.onclick = () => {
          selectedProtocol = p;
          renderList();
          void renderPreview();
        };
      }
    };

    const renderPreview = async () => {
      previewEl.empty();
      if (!selectedProtocol) return;
      const f = this.app.vault.getAbstractFileByPath(selectedProtocol.filePath);
      if (!(f instanceof TFile)) return;
      const raw = await this.app.vault.read(f);
      const body = extractBodyWithoutFrontmatter(raw);
      previewEl.createEl("div", {
        cls: "obeln-panel-subtitle",
        text: lang === "en" ? "SOP Step Preview:" : "步骤内容预览：",
      });
      previewEl.createEl("pre", { cls: "obeln-code-preview", text: body });
    };

    searchInput.oninput = () => {
      query = searchInput.value;
      renderList();
    };

    renderList();
    void renderPreview();

    new Setting(contentEl)
      .setName(lang === "en" ? "Insertion Mode" : "步骤插入方式")
      .setDesc(
        lang === "en"
          ? "Snapshot expansion protects historical experiments from future SOP edits."
          : "默认「快照拷贝展开 + 双链溯源」，既能直接勾选打钩与微调本次参数，又防止日后修改标准步骤篡改历史记录。"
      )
      .addDropdown((dd) =>
        dd
          .addOption(
            "snapshot",
            lang === "en"
              ? "Snapshot Copy + Backlink (Recommended)"
              : "快照拷贝展开 + 自动双链溯源（推荐）"
          )
          .addOption(
            "embed",
            lang === "en" ? "Dynamic Embed ![[Protocol]]" : "纯动态嵌入引用 ![[步骤]]"
          )
          .setValue(insertMode)
          .onChange((v) => (insertMode = v as "snapshot" | "embed"))
      );

    const footer = contentEl.createDiv({ cls: "obeln-modal-footer" });
    footer.createEl("button", { text: lang === "en" ? "Cancel" : "取消" }).onclick = () =>
      this.close();
    const okBtn = footer.createEl("button", {
      cls: "mod-cta",
      text: lang === "en" ? "Insert Protocol" : "插入步骤",
    });
    okBtn.onclick = async () => {
      if (!selectedProtocol) {
        new Notice(lang === "en" ? "Please select a protocol." : "请选择一个步骤");
        return;
      }
      const pFile = this.app.vault.getAbstractFileByPath(selectedProtocol.filePath);
      if (!(pFile instanceof TFile)) return;
      const pBody = extractBodyWithoutFrontmatter(await this.app.vault.read(pFile));
      const expMd = await this.app.vault.read(this.experimentFile);
      const today = new Date().toISOString().slice(0, 10);
      const nextMd = insertProtocolIntoExperiment(
        expMd,
        selectedProtocol.basename,
        selectedProtocol.id,
        pBody,
        insertMode,
        lang,
        today
      );
      await this.app.vault.modify(this.experimentFile, nextMd);
      await this.plugin.indexer.syncExperimentFrontmatterArray(
        this.experimentFile,
        "protocols",
        [selectedProtocol.basename]
      );
      new Notice(
        lang === "en"
          ? `Protocol [[${selectedProtocol.basename}]] inserted!`
          : `已插入标准步骤 [[${selectedProtocol.basename}]]！`
      );
      this.close();
    };
  }
}

export class LinkRawDataModal extends Modal {
  private plugin: ObElnPlugin;
  private experimentFile: TFile;
  private experimentId: string;

  constructor(app: App, plugin: ObElnPlugin, experimentFile: TFile, experimentId: string) {
    super(app);
    this.plugin = plugin;
    this.experimentFile = experimentFile;
    this.experimentId = experimentId || experimentFile.basename;
  }

  onOpen(): void {
    const { contentEl } = this;
    const lang = this.plugin.settings.language;
    contentEl.empty();
    contentEl.addClass("obeln-modal");

    let linkMode: "external" | "vault_copy" = "external";
    let externalPath = "";
    let displayLabel = "";
    let descriptionNote = "";
    let pickedBrowserFile: File | null = null;

    const render = () => {
      contentEl.empty();
      contentEl.createEl("h2", {
        text:
          lang === "en"
            ? "Link Raw Experimental Data (Non-embedded Link)"
            : "关联原始实验数据（非嵌入点击链接）",
      });

      const switchBar = contentEl.createDiv({ cls: "obeln-pill-switch" });
      const extBtn = switchBar.createEl("button", {
        cls: `obeln-pill-btn ${linkMode === "external" ? "is-active" : ""}`,
        text:
          lang === "en"
            ? "🔗 External Disk / NAS (file://)"
            : "🔗 外部磁盘 / 共享盘大文件 (file://)",
      });
      const copyBtn = switchBar.createEl("button", {
        cls: `obeln-pill-btn ${linkMode === "vault_copy" ? "is-active" : ""}`,
        text:
          lang === "en"
            ? "📁 Copy into Vault Experiment Folder"
            : "📁 拷入库内本实验附件目录 ([[链接]])",
      });
      extBtn.onclick = () => {
        linkMode = "external";
        render();
      };
      copyBtn.onclick = () => {
        linkMode = "vault_copy";
        render();
      };

      if (linkMode === "external") {
        contentEl.createDiv({
          cls: "obeln-callout-hint",
          text:
            lang === "en"
              ? "Ideal for large raw instrument files (.raw, .fcs, .tif, sequencing folders). Keeps your Obsidian Vault lightweight while linking directly to the original file/folder."
              : "适合大型仪器下机原文件（如质谱 .raw、流式 .fcs、高清原图或整个数据文件夹），不占用笔记库体积，点击链接直接调用本地系统打开。",
        });

        let pathInputEl: HTMLInputElement | null = null;
        let labelInputEl: HTMLInputElement | null = null;

        new Setting(contentEl)
          .setName(lang === "en" ? "Local / Shared Path *" : "本地或共享盘文件/文件夹路径 *")
          .addText((txt) => {
            pathInputEl = txt.inputEl;
            txt
              .setValue(externalPath)
              .setPlaceholder("/Users/lab/RawData/20261221_WB_Raw.tif")
              .onChange((v) => (externalPath = v));
          })
          .addButton((btn) =>
            btn
              .setButtonText(lang === "en" ? "Browse File" : "选择本地文件")
              .onClick(() => {
                const input = document.createElement("input");
                input.type = "file";
                input.onchange = () => {
                  const f = input.files?.[0] as (File & { path?: string }) | undefined;
                  if (!f) return;
                  if (f.path) {
                    externalPath = f.path;
                    if (pathInputEl) pathInputEl.value = externalPath;
                  } else {
                    new Notice(
                      lang === "en"
                        ? "Browser sandbox hid full disk path; please paste the path or use 'Copy into Vault'."
                        : "当前环境未暴露绝对路径，请直接粘贴文件/文件夹路径或切换为「拷入库内」模式。"
                    );
                  }
                  if (!displayLabel) {
                    displayLabel = f.name;
                    if (labelInputEl) labelInputEl.value = displayLabel;
                  }
                };
                input.click();
              })
          );

        new Setting(contentEl)
          .setName(lang === "en" ? "Link Display Name" : "显示名称")
          .addText((txt) => {
            labelInputEl = txt.inputEl;
            txt
              .setValue(displayLabel)
              .setPlaceholder(lang === "en" ? "e.g., Raw Flow Cytometry FCS Bundle" : "例如：流式细胞仪下机原始 FCS 数据包")
              .onChange((v) => (displayLabel = v));
          });
      } else {
        contentEl.createDiv({
          cls: "obeln-callout-hint",
          text:
            lang === "en"
              ? `Copies the raw file into ${this.plugin.settings.folders.attachments}/${this.experimentId}/ and inserts a clean clickable [[WikiLink]] (not embedded).`
              : `将中小型原始数据（如 .xlsx, .csv, .ab1 测序峰图）拷贝归入 ${this.plugin.settings.folders.attachments}/${this.experimentId}/，并以非嵌入点击双链形式插入正文。`,
        });

        const fileInfoText = pickedBrowserFile
          ? pickedBrowserFile.name
          : lang === "en"
          ? "No file chosen yet"
          : "尚未选择文件";

        new Setting(contentEl)
          .setName(lang === "en" ? "Select Raw File *" : "选择要归档入库的原始文件 *")
          .setDesc(fileInfoText)
          .addButton((btn) =>
            btn
              .setButtonText(lang === "en" ? "Choose File" : "选择文件")
              .onClick(() => {
                const input = document.createElement("input");
                input.type = "file";
                input.onchange = () => {
                  pickedBrowserFile = input.files?.[0] ?? null;
                  if (pickedBrowserFile && !displayLabel) {
                    displayLabel = pickedBrowserFile.name;
                  }
                  render();
                };
                input.click();
              })
          );

        new Setting(contentEl)
          .setName(lang === "en" ? "Link Alias" : "链接显示标题")
          .addText((txt) =>
            txt.setValue(displayLabel).onChange((v) => (displayLabel = v))
          );
      }

      new Setting(contentEl)
        .setName(lang === "en" ? "Data Note / Instrument Info" : "数据说明 / 下机备注")
        .addText((txt) =>
          txt
            .setValue(descriptionNote)
            .setPlaceholder(lang === "en" ? "e.g., BCA raw OD562 plate reader export" : "例如：酶标仪 BCA 定量 OD562 原始读数表")
            .onChange((v) => (descriptionNote = v))
        );

      const footer = contentEl.createDiv({ cls: "obeln-modal-footer" });
      footer.createEl("button", { text: lang === "en" ? "Cancel" : "取消" }).onclick = () =>
        this.close();
      const okBtn = footer.createEl("button", {
        cls: "mod-cta",
        text: lang === "en" ? "Insert Raw Data Link" : "插入原始数据链接",
      });
      okBtn.onclick = async () => {
        let linkMd = "";
        if (linkMode === "external") {
          const cleanPath = externalPath.trim();
          if (!cleanPath) {
            new Notice(lang === "en" ? "Please specify a path." : "请填写或选择本地路径");
            return;
          }
          const normalizedSlash = cleanPath.replace(/\\/g, "/");
          const url = normalizedSlash.startsWith("file://")
            ? normalizedSlash
            : normalizedSlash.startsWith("/")
            ? `file://${encodeURI(normalizedSlash)}`
            : `file:///${encodeURI(normalizedSlash)}`;
          const label =
            displayLabel.trim() ||
            normalizedSlash.split("/").filter(Boolean).pop() ||
            "Raw Data";
          linkMd = `📄 [${label}](${url})`;
        } else {
          if (!pickedBrowserFile) {
            new Notice(lang === "en" ? "Please choose a file to archive." : "请先选择要归档的文件");
            return;
          }
          const expAttFolder = normalizePath(
            `${this.plugin.settings.folders.attachments}/${sanitizeFileName(this.experimentId)}`
          );
          await this.plugin.indexer.ensureFolder(expAttFolder);
          const safeFile = sanitizeFileName(pickedBrowserFile.name);
          const destPath = normalizePath(`${expAttFolder}/${safeFile}`);
          const existing = this.app.vault.getAbstractFileByPath(destPath);
          if (!(existing instanceof TFile)) {
            const buf = await pickedBrowserFile.arrayBuffer();
            await this.app.vault.createBinary(destPath, buf);
          }
          const label = displayLabel.trim() || safeFile;
          linkMd = `📎 [[${destPath}|${label}]]`;
        }

        const bullet = `- ${linkMd}${descriptionNote.trim() ? ` — ${descriptionNote.trim()}` : ""}`;
        const curMd = await this.app.vault.read(this.experimentFile);
        const nextMd = appendBulletToSection(
          curMd,
          [t("zh", "rawDataSectionHeading"), t("en", "rawDataSectionHeading")],
          t(lang, "rawDataSectionHeading"),
          bullet
        );
        await this.app.vault.modify(this.experimentFile, nextMd);
        new Notice(
          lang === "en" ? "Raw data link added!" : "原始数据链接已插入至「原始数据归档」区块！"
        );
        this.close();
      };
    };

    render();
  }
}

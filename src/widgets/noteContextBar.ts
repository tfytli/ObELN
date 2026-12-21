import { MarkdownView, Notice, TFile } from "obsidian";
import type ObElnPlugin from "../main";
import {
  AnyElnItem,
  EquipmentItem,
  EquipmentStatus,
  ExperimentItem,
  ExperimentOutcome,
  ExperimentStatus,
  ProjectItem,
  ProtocolItem,
  ReagentItem,
  SampleItem,
  StockStatus,
} from "../types";
import { t } from "../i18n";
import { formatEquipmentCitation, formatReagentCitation } from "../core/citation";
import { getSciCrunchUrl } from "../core/vendors";
import { splitHighlightSegments } from "../core/search";
import {
  InsertProtocolModal,
  InsertResourceModal,
  LinkRawDataModal,
} from "../modals/insertModals";
import { CreateExperimentModal, CreateSampleModal } from "../modals/createModals";
import { MethodsExportModal } from "../modals/methodsExportModal";

export class NoteContextBarManager {
  private plugin: ObElnPlugin;
  private drawerOpenState = new Map<string, boolean>();
  private ledgerSearchState = new Map<string, string>();

  constructor(plugin: ObElnPlugin) {
    this.plugin = plugin;
  }

  refreshAllMarkdownViews(): void {
    const leaves = this.plugin.app.workspace.getLeavesOfType("markdown");
    for (const leaf of leaves) {
      if (leaf.view instanceof MarkdownView) {
        this.mountOnView(leaf.view);
      }
    }
  }

  cleanupAll(): void {
    document.querySelectorAll(".obeln-context-host").forEach((el) => el.remove());
    document.querySelectorAll(".obeln-project-ledger-inline").forEach((el) => el.remove());
    document.querySelectorAll(".obeln-is-locked").forEach((el) =>
      el.classList.remove("obeln-is-locked")
    );
  }

  mountOnView(view: MarkdownView): void {
    const contentEl = view.contentEl;
    const file = view.file;

    // Avoid interrupting typing if the user is actively typing in this view's ledger search box
    const active = document.activeElement;
    if (
      file &&
      active instanceof HTMLInputElement &&
      active.classList.contains("obeln-ledger-search-input") &&
      contentEl.contains(active) &&
      contentEl.dataset.obelnFilePath === file.path
    ) {
      return;
    }

    const existing = contentEl.querySelector(":scope > .obeln-context-host");
    if (existing) existing.remove();
    contentEl.querySelectorAll(".obeln-project-ledger-inline").forEach((el) => el.remove());
    contentEl.classList.remove("obeln-is-locked");

    if (!file) {
      delete contentEl.dataset.obelnFilePath;
      return;
    }
    contentEl.dataset.obelnFilePath = file.path;

    const item = this.plugin.indexer.getItemForFile(file);
    if (!item) return;

    const host = document.createElement("div");
    host.className = `obeln-context-host obeln-context-${item.elnType}`;
    contentEl.prepend(host);

    this.renderItemHeader(host, view, file, item);
  }

  private renderItemHeader(
    host: HTMLElement,
    view: MarkdownView,
    file: TFile,
    item: AnyElnItem
  ): void {
    switch (item.elnType) {
      case "experiment":
        this.renderExperimentBar(host, view, file, item);
        break;
      case "project":
        this.renderProjectBar(host, view, file, item);
        break;
      case "reagent":
        this.renderReagentBar(host, file, item);
        break;
      case "equipment":
        this.renderEquipmentBar(host, file, item);
        break;
      case "protocol":
        this.renderProtocolBar(host, file, item);
        break;
      case "sample":
        this.renderSampleBar(host, file, item);
        break;
    }
  }

  private openNoteByTarget(target: string, split = false): void {
    const clean = target.replace(/^\[\[|\]\]$/g, "");
    const resolved =
      this.plugin.app.metadataCache.getFirstLinkpathDest(clean, "") ??
      (this.plugin.app.vault.getAbstractFileByPath(clean) instanceof TFile
        ? (this.plugin.app.vault.getAbstractFileByPath(clean) as TFile)
        : null);
    if (resolved) {
      const leaf = split
        ? this.plugin.app.workspace.getLeaf("split")
        : this.plugin.app.workspace.getLeaf(false);
      void leaf.openFile(resolved);
    } else {
      new Notice(
        this.plugin.settings.language === "en"
          ? `File not found: ${clean}`
          : `未找到关联文件：${clean}`
      );
    }
  }

  private renderExperimentBar(
    host: HTMLElement,
    view: MarkdownView,
    file: TFile,
    exp: ExperimentItem
  ): void {
    const lang = this.plugin.settings.language;

    if (exp.locked) {
      view.contentEl.classList.add("obeln-is-locked");
      const lockBanner = host.createDiv({ cls: "obeln-lock-banner" });
      lockBanner.createSpan({ text: `🔒 ${t(lang, "lockedBanner")}` });
      const unlockBtn = lockBanner.createEl("button", {
        cls: "obeln-btn obeln-btn-warn",
        text: t(lang, "unlockExperiment"),
      });
      unlockBtn.onclick = async () => {
        const nowStr = new Date().toISOString().slice(0, 16).replace("T", " ");
        await this.plugin.app.fileManager.processFrontMatter(file, (fm) => {
          fm.locked = false;
          fm.revised_at = nowStr;
        });
        new Notice(
          lang === "en"
            ? `Experiment unlocked (revised_at: ${nowStr})`
            : `已解锁实验记录，已自动记录修订时间：${nowStr}`
        );
      };
      return;
    }

    const bar = host.createDiv({ cls: "obeln-toolbar" });

    // Left: ID + Project link + Status & Outcome dropdowns
    const metaGroup = bar.createDiv({ cls: "obeln-toolbar-group" });
    if (exp.id) {
      metaGroup.createSpan({ cls: "obeln-id-tag", text: exp.id });
    }
    if (exp.project) {
      const projChip = metaGroup.createEl("button", {
        cls: "obeln-link-pill",
        text: `📁 ${exp.project}${exp.stage ? " · " + exp.stage : ""}`,
      });
      projChip.onclick = () => this.openNoteByTarget(exp.project);
    }

    const statusSelect = metaGroup.createEl("select", { cls: "obeln-compact-select" });
    const statuses: Array<[ExperimentStatus, string]> = [
      ["planned", t(lang, "statusPlanned")],
      ["in_progress", t(lang, "statusInProgress")],
      ["analyzing", t(lang, "statusAnalyzing")],
      ["completed", t(lang, "statusCompleted")],
    ];
    for (const [val, label] of statuses) {
      statusSelect.createEl("option", { value: val, text: label });
    }
    statusSelect.value = exp.status;
    statusSelect.onchange = async () => {
      const nextStatus = statusSelect.value as ExperimentStatus;
      await this.plugin.app.fileManager.processFrontMatter(file, (fm) => {
        fm.status = nextStatus;
        if (nextStatus === "completed" && !fm.completed_at) {
          fm.completed_at = new Date().toISOString().slice(0, 10);
        }
      });
    };

    const outcomeSelect = metaGroup.createEl("select", { cls: "obeln-compact-select" });
    const outcomes: Array<[ExperimentOutcome, string]> = [
      ["pending", t(lang, "outcomePending")],
      ["expected", t(lang, "outcomeExpected")],
      ["unexpected", t(lang, "outcomeUnexpected")],
    ];
    for (const [val, label] of outcomes) {
      outcomeSelect.createEl("option", { value: val, text: label });
    }
    outcomeSelect.value = exp.outcome;
    outcomeSelect.onchange = async () => {
      await this.plugin.app.fileManager.processFrontMatter(file, (fm) => {
        fm.outcome = outcomeSelect.value;
      });
    };

    // Right: Modular Insertion & Utility actions
    const actGroup = bar.createDiv({ cls: "obeln-toolbar-group" });

    const btnEqp = actGroup.createEl("button", {
      cls: "obeln-btn",
      text: t(lang, "insertEquipment"),
    });
    btnEqp.onclick = () =>
      new InsertResourceModal(this.plugin.app, this.plugin, file, "equipment", view.editor).open();

    const btnStep = actGroup.createEl("button", {
      cls: "obeln-btn",
      text: t(lang, "insertProtocol"),
    });
    btnStep.onclick = () => new InsertProtocolModal(this.plugin.app, this.plugin, file).open();

    const btnRgt = actGroup.createEl("button", {
      cls: "obeln-btn obeln-btn-primary",
      text: t(lang, "insertReagentSample"),
    });
    btnRgt.onclick = () =>
      new InsertResourceModal(
        this.plugin.app,
        this.plugin,
        file,
        "reagent_sample",
        view.editor
      ).open();

    const btnOutSample = actGroup.createEl("button", {
      cls: "obeln-btn",
      text: t(lang, "registerOutputSample"),
    });
    btnOutSample.onclick = () =>
      new CreateSampleModal(this.plugin.app, this.plugin, {
        sourceExperimentFile: file,
        sourceExperimentItem: exp,
      }).open();

    const btnRaw = actGroup.createEl("button", {
      cls: "obeln-btn",
      text: t(lang, "linkRawData"),
    });
    btnRaw.onclick = () =>
      new LinkRawDataModal(this.plugin.app, this.plugin, file, exp.id).open();

    const btnClone = actGroup.createEl("button", {
      cls: "obeln-btn",
      text: `🧬 ${t(lang, "cloneExperiment")}`,
    });
    btnClone.onclick = () =>
      new CreateExperimentModal(this.plugin.app, this.plugin, { cloneSource: exp }).open();

    const btnExport = actGroup.createEl("button", {
      cls: "obeln-btn",
      text: `📄 ${t(lang, "exportMethods")}`,
    });
    btnExport.onclick = () =>
      new MethodsExportModal(this.plugin.app, this.plugin, { singleExperiment: exp }).open();

    const btnLock = actGroup.createEl("button", {
      cls: "obeln-btn",
      text: `🔒 ${t(lang, "lockExperiment")}`,
    });
    btnLock.onclick = async () => {
      await this.plugin.app.fileManager.processFrontMatter(file, (fm) => {
        fm.locked = true;
        if (!fm.completed_at) {
          fm.completed_at = new Date().toISOString().slice(0, 10);
        }
      });
      new Notice(
        lang === "en"
          ? "Experiment archived & soft-locked."
          : "实验记录已归档并开启防误触锁定。"
      );
    };
  }

  private renderProjectBar(
    host: HTMLElement,
    view: MarkdownView,
    file: TFile,
    proj: ProjectItem
  ): void {
    const lang = this.plugin.settings.language;
    const exps = this.plugin.indexer.getExperimentsForProject(proj);
    const outSamples = this.plugin.indexer.getOutputSamplesForProject(proj);
    const completedCount = exps.filter((e) => e.status === "completed").length;

    const bar = host.createDiv({ cls: "obeln-toolbar" });
    const left = bar.createDiv({ cls: "obeln-toolbar-group" });
    if (proj.id) left.createSpan({ cls: "obeln-id-tag", text: proj.id });
    left.createSpan({
      cls: "obeln-stat-pill",
      text:
        lang === "en"
          ? `Experiments: ${completedCount}/${exps.length} Completed · Samples: ${outSamples.length}`
          : `所属实验：${completedCount}/${exps.length} 已完成 · 产出样本：${outSamples.length}`,
    });

    const right = bar.createDiv({ cls: "obeln-toolbar-group" });
    const newExpBtn = right.createEl("button", {
      cls: "obeln-btn obeln-btn-primary",
      text: lang === "en" ? "+ New Experiment in Project" : "+ 在本课题下新建实验",
    });
    newExpBtn.onclick = () =>
      new CreateExperimentModal(this.plugin.app, this.plugin, {
        defaultProjectBasename: proj.basename,
      }).open();

    const exportBtn = right.createEl("button", {
      cls: "obeln-btn",
      text: `📄 ${t(lang, "exportMethods")}`,
    });
    exportBtn.onclick = () =>
      new MethodsExportModal(this.plugin.app, this.plugin, { project: proj }).open();

    const formatToggleLabel = (open: boolean): string =>
      open
        ? lang === "en"
          ? "Hide Linkage ▴"
          : "收起课题台账 ▴"
        : lang === "en"
        ? `Show Linkage (${exps.length}) ▾`
        : `展开课题台账 (${exps.length}) ▾`;

    const isOpen = this.drawerOpenState.get(file.path) ?? true;
    const toggleBtn = right.createEl("button", {
      cls: "obeln-btn",
      text: formatToggleLabel(isOpen),
    });

    const buildLedgerElement = (open: boolean): HTMLElement => {
      const wrapper = document.createElement("div");
      wrapper.className = "obeln-project-ledger-inline";
      wrapper.setAttribute("contenteditable", "false");
      wrapper.style.display = open ? "block" : "none";

      const drawer = wrapper.createDiv({ cls: "obeln-linkage-drawer" });
      this.renderExperimentsMiniTable(
        drawer,
        exps,
        t(lang, "backlinkProjectExperiments"),
        true,
        file.path
      );
      if (outSamples.length > 0) {
        const smpRow = drawer.createDiv({ cls: "obeln-lineage-strip" });
        smpRow.createEl("strong", { text: `${t(lang, "backlinkProjectSamples")}: ` });
        for (const s of outSamples) {
          const b = smpRow.createEl("button", { cls: "obeln-link-pill", text: `🧫 ${s.title}` });
          b.onclick = () => this.openNoteByTarget(s.filePath);
        }
      }
      return wrapper;
    };

    const mountedLedgers: HTMLElement[] = [];

    const mountBelowProperties = (): boolean => {
      view.contentEl.querySelectorAll(".obeln-project-ledger-inline").forEach((el) => el.remove());
      mountedLedgers.length = 0;

      const metaContainers = Array.from(
        view.contentEl.querySelectorAll<HTMLElement>(".metadata-container")
      );
      if (metaContainers.length === 0) return false;

      const openNow = this.drawerOpenState.get(file.path) ?? true;
      for (const metaEl of metaContainers) {
        const ledger = buildLedgerElement(openNow);
        metaEl.insertAdjacentElement("afterend", ledger);
        mountedLedgers.push(ledger);
      }
      return true;
    };

    if (!mountBelowProperties()) {
      // Fallback: wait one frame in case Obsidian hasn't painted .metadata-container yet
      requestAnimationFrame(() => {
        if (!host.isConnected || view.file?.path !== file.path) return;
        if (!mountBelowProperties()) {
          const openNow = this.drawerOpenState.get(file.path) ?? true;
          const fallbackLedger = buildLedgerElement(openNow);
          host.appendChild(fallbackLedger);
          mountedLedgers.push(fallbackLedger);
        }
      });
    }

    toggleBtn.onclick = () => {
      const currentlyOpen = this.drawerOpenState.get(file.path) ?? true;
      const next = !currentlyOpen;
      this.drawerOpenState.set(file.path, next);
      toggleBtn.setText(formatToggleLabel(next));
      for (const ledger of mountedLedgers) {
        ledger.style.display = next ? "block" : "none";
      }
    };
  }

  private renderReagentBar(host: HTMLElement, file: TFile, rgt: ReagentItem): void {
    const lang = this.plugin.settings.language;
    const usedExps = this.plugin.indexer.getExperimentsUsingItem(rgt);

    const bar = host.createDiv({ cls: "obeln-toolbar" });
    const left = bar.createDiv({ cls: "obeln-toolbar-group" });
    if (rgt.id) left.createSpan({ cls: "obeln-id-tag", text: rgt.id });
    left.createSpan({
      cls: `obeln-badge obeln-badge-${rgt.subtype}`,
      text: rgt.subtype === "antibody" ? `🧬 ${t(lang, "subtypeAntibody")}` : `🧪 ${t(lang, "subtypeGeneral")}`,
    });

    const stockSel = left.createEl("select", { cls: "obeln-compact-select" });
    stockSel.createEl("option", { value: "sufficient", text: `🟢 ${t(lang, "stockSufficient")}` });
    stockSel.createEl("option", { value: "low", text: `🟠 ${t(lang, "stockLow")}` });
    stockSel.createEl("option", { value: "empty", text: `🔴 ${t(lang, "stockEmpty")}` });
    stockSel.value = rgt.stockStatus;
    stockSel.onchange = async () => {
      await this.plugin.app.fileManager.processFrontMatter(file, (fm) => {
        fm.stock_status = stockSel.value as StockStatus;
      });
    };

    const right = bar.createDiv({ cls: "obeln-toolbar-group" });

    // 1-Click Paper Citation Copy + Preset Selector
    const copyCompactBtn = right.createEl("button", {
      cls: "obeln-btn obeln-btn-primary",
      text: `📋 ${t(lang, "copyCitation")}`,
      attr: {
        title: formatReagentCitation(rgt, this.plugin.settings.citation),
      },
    });
    copyCompactBtn.onclick = async () => {
      const preset =
        rgt.subtype === "antibody" && this.plugin.settings.citation.defaultPreset === "antibody_detail"
          ? "antibody_detail"
          : this.plugin.settings.citation.defaultPreset;
      const text = formatReagentCitation(rgt, this.plugin.settings.citation, preset);
      await navigator.clipboard.writeText(text);
      new Notice(`${t(lang, "copiedCitation")}${text}`);
    };

    if (rgt.subtype === "antibody") {
      const copyAbFullBtn = right.createEl("button", {
        cls: "obeln-btn",
        text: lang === "en" ? "📋 Full Ab Citation" : "📋 复制完整抗体引用",
      });
      copyAbFullBtn.onclick = async () => {
        const text = formatReagentCitation(rgt, this.plugin.settings.citation, "antibody_detail");
        await navigator.clipboard.writeText(text);
        new Notice(`${t(lang, "copiedCitation")}${text}`);
      };
    }

    if (rgt.productUrl) {
      const urlBtn = right.createEl("button", {
        cls: "obeln-btn",
        text: `🌐 ${t(lang, "openOnlineManual")}`,
      });
      urlBtn.onclick = () => window.open(rgt.productUrl, "_blank");
    }

    if (rgt.datasheetFile) {
      const pdfBtn = right.createEl("button", {
        cls: "obeln-btn",
        text: `📄 ${t(lang, "openLocalPdf")}`,
      });
      pdfBtn.onclick = () => this.openNoteByTarget(rgt.datasheetFile, true);
    }

    if (rgt.rrid) {
      const rridBtn = right.createEl("button", {
        cls: "obeln-btn",
        text: `🔎 ${rgt.rrid}`,
        attr: { title: t(lang, "verifyRrid") },
      });
      rridBtn.onclick = () => window.open(getSciCrunchUrl(rgt.rrid), "_blank");
    }

    this.renderCollapsibleUsageDrawer(host, file.path, usedExps);
  }

  private renderEquipmentBar(host: HTMLElement, file: TFile, eqp: EquipmentItem): void {
    const lang = this.plugin.settings.language;
    const usedExps = this.plugin.indexer.getExperimentsUsingItem(eqp);

    const bar = host.createDiv({ cls: "obeln-toolbar" });
    const left = bar.createDiv({ cls: "obeln-toolbar-group" });
    if (eqp.id) left.createSpan({ cls: "obeln-id-tag", text: eqp.id });

    const stSel = left.createEl("select", { cls: "obeln-compact-select" });
    stSel.createEl("option", { value: "normal", text: `🟢 ${t(lang, "eqpNormal")}` });
    stSel.createEl("option", { value: "maintenance", text: `🟠 ${t(lang, "eqpMaintenance")}` });
    stSel.createEl("option", { value: "offline", text: `🔴 ${t(lang, "eqpOffline")}` });
    stSel.value = eqp.status;
    stSel.onchange = async () => {
      await this.plugin.app.fileManager.processFrontMatter(file, (fm) => {
        fm.status = stSel.value as EquipmentStatus;
      });
    };

    const right = bar.createDiv({ cls: "obeln-toolbar-group" });
    const copyBtn = right.createEl("button", {
      cls: "obeln-btn obeln-btn-primary",
      text: `📋 ${t(lang, "copyCitation")}`,
    });
    copyBtn.onclick = async () => {
      const text = formatEquipmentCitation(eqp, this.plugin.settings.citation);
      await navigator.clipboard.writeText(text);
      new Notice(`${t(lang, "copiedCitation")}${text}`);
    };

    if (eqp.productUrl) {
      right.createEl("button", {
        cls: "obeln-btn",
        text: `🌐 ${t(lang, "openOnlineManual")}`,
      }).onclick = () => window.open(eqp.productUrl, "_blank");
    }
    if (eqp.datasheetFile) {
      right.createEl("button", {
        cls: "obeln-btn",
        text: `📄 ${t(lang, "openLocalPdf")}`,
      }).onclick = () => this.openNoteByTarget(eqp.datasheetFile, true);
    }

    this.renderCollapsibleUsageDrawer(host, file.path, usedExps);
  }

  private renderProtocolBar(host: HTMLElement, file: TFile, prt: ProtocolItem): void {
    const lang = this.plugin.settings.language;
    const usedExps = this.plugin.indexer.getExperimentsUsingItem(prt);

    const bar = host.createDiv({ cls: "obeln-toolbar" });
    const left = bar.createDiv({ cls: "obeln-toolbar-group" });
    if (prt.id) left.createSpan({ cls: "obeln-id-tag", text: prt.id });
    if (prt.duration) {
      left.createSpan({ cls: "obeln-stat-pill", text: `⏱ ${prt.duration}` });
    }
    left.createSpan({
      cls: "obeln-stat-pill",
      text:
        lang === "en"
          ? `Applied in ${usedExps.length} experiment(s)`
          : `已被 ${usedExps.length} 次实验采用`,
    });

    this.renderCollapsibleUsageDrawer(host, file.path, usedExps);
  }

  private renderSampleBar(host: HTMLElement, file: TFile, smp: SampleItem): void {
    const lang = this.plugin.settings.language;
    const usedExps = this.plugin.indexer.getExperimentsUsingItem(smp);
    const lineage = this.plugin.indexer.getSampleLineage(smp);

    const bar = host.createDiv({ cls: "obeln-toolbar" });
    const left = bar.createDiv({ cls: "obeln-toolbar-group" });
    if (smp.id) left.createSpan({ cls: "obeln-id-tag", text: smp.id });
    if (smp.sampleType) left.createSpan({ cls: "obeln-stat-pill", text: smp.sampleType });

    const stockSel = left.createEl("select", { cls: "obeln-compact-select" });
    stockSel.createEl("option", { value: "sufficient", text: `🟢 ${t(lang, "stockSufficient")}` });
    stockSel.createEl("option", { value: "low", text: `🟠 ${t(lang, "stockLow")}` });
    stockSel.createEl("option", { value: "empty", text: `🔴 ${t(lang, "stockEmpty")}` });
    stockSel.value = smp.stockStatus;
    stockSel.onchange = async () => {
      await this.plugin.app.fileManager.processFrontMatter(file, (fm) => {
        fm.stock_status = stockSel.value as StockStatus;
      });
    };

    // Lineage visual strip
    const lineageBox = host.createDiv({ cls: "obeln-lineage-panel" });
    lineageBox.createEl("strong", { text: `🧬 ${t(lang, "backlinkSampleLineage")}: ` });

    if (lineage.parents.length > 0) {
      for (const p of lineage.parents) {
        const b = lineageBox.createEl("button", {
          cls: "obeln-link-pill",
          text: `${lang === "en" ? "Parent" : "父样本"}: ${p.title}`,
        });
        b.onclick = () => this.openNoteByTarget(p.filePath);
      }
      lineageBox.createSpan({ cls: "obeln-lineage-arrow", text: " → " });
    }

    if (lineage.sourceExp) {
      const b = lineageBox.createEl("button", {
        cls: "obeln-link-pill",
        text: `${lang === "en" ? "Produced by" : "产出实验"}: ${lineage.sourceExp.id || lineage.sourceExp.title}`,
      });
      b.onclick = () => this.openNoteByTarget(lineage.sourceExp!.filePath);
      lineageBox.createSpan({ cls: "obeln-lineage-arrow", text: " → " });
    }

    lineageBox.createSpan({ cls: "obeln-current-node", text: `[ ${smp.title} ]` });

    if (lineage.children.length > 0) {
      lineageBox.createSpan({ cls: "obeln-lineage-arrow", text: " → " });
      for (const c of lineage.children) {
        const b = lineageBox.createEl("button", {
          cls: "obeln-link-pill",
          text: `${lang === "en" ? "Derived" : "衍生子样本"}: ${c.title}`,
        });
        b.onclick = () => this.openNoteByTarget(c.filePath);
      }
    }

    this.renderCollapsibleUsageDrawer(host, file.path, usedExps);
  }

  private renderCollapsibleUsageDrawer(
    host: HTMLElement,
    filePath: string,
    exps: ExperimentItem[]
  ): void {
    const lang = this.plugin.settings.language;
    const isOpen = this.drawerOpenState.get(filePath) ?? exps.length > 0;

    const toggleRow = host.createDiv({ cls: "obeln-drawer-toggle-row" });
    const toggleBtn = toggleRow.createEl("button", {
      cls: "obeln-drawer-toggle-btn",
      text: `${t(lang, "backlinkUsageHistory")} (${exps.length}) ${isOpen ? "▴" : "▾"}`,
    });

    const drawer = host.createDiv({ cls: "obeln-linkage-drawer" });
    drawer.style.display = isOpen ? "block" : "none";
    toggleBtn.onclick = () => {
      const next = drawer.style.display === "none";
      drawer.style.display = next ? "block" : "none";
      this.drawerOpenState.set(filePath, next);
      toggleBtn.setText(`${t(lang, "backlinkUsageHistory")} (${exps.length}) ${next ? "▴" : "▾"}`);
    };

    this.renderExperimentsMiniTable(drawer, exps, "", false, filePath);
  }

  private renderHighlightedText(container: HTMLElement, text: string, query: string): void {
    const segments = splitHighlightSegments(text, query);
    for (const seg of segments) {
      if (seg.match) {
        container.createEl("mark", { cls: "obeln-search-mark", text: seg.text });
      } else {
        container.appendText(seg.text);
      }
    }
  }

  private renderExperimentsMiniTable(
    container: HTMLElement,
    exps: ExperimentItem[],
    heading: string,
    showStage: boolean,
    stateKey: string
  ): void {
    const lang = this.plugin.settings.language;

    if (exps.length === 0) {
      if (heading) {
        container.createDiv({ cls: "obeln-panel-subtitle", text: heading });
      }
      container.createDiv({ cls: "obeln-empty-hint", text: t(lang, "noLinkedRecords") });
      return;
    }

    const headerRow = container.createDiv({
      cls: heading ? "obeln-ledger-header" : "obeln-ledger-header is-centered",
    });
    if (heading) {
      headerRow.createDiv({ cls: "obeln-panel-subtitle", text: heading });
    }

    const searchWrap = headerRow.createDiv({ cls: "obeln-ledger-search-wrap" });
    const searchBox = searchWrap.createDiv({ cls: "obeln-search-box" });
    const searchInput = searchBox.createEl("input", {
      type: "text",
      cls: "obeln-ledger-search-input",
      placeholder: t(lang, "ledgerSearchPlaceholder"),
    });
    const initialQuery = this.ledgerSearchState.get(stateKey) ?? "";
    searchInput.value = initialQuery;

    // Prevent Obsidian/CodeMirror editor hotkeys from intercepting typing in inline ledger
    searchInput.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape" && searchInput.value) {
        searchInput.value = "";
        this.ledgerSearchState.set(stateKey, "");
        void renderTableRows();
      }
    });

    const clearBtn = searchBox.createEl("button", {
      cls: "obeln-search-clear-btn",
      text: "×",
      attr: {
        type: "button",
        "aria-label": lang === "en" ? "Clear search" : "清空搜索",
      },
    });
    clearBtn.style.display = initialQuery ? "inline-flex" : "none";

    const matchBadge = searchWrap.createSpan({ cls: "obeln-count-pill obeln-ledger-match-badge" });
    matchBadge.style.display = "none";

    const tableWrap = container.createDiv({ cls: "obeln-ledger-table-wrap" });
    let renderSeq = 0;

    const renderTableRows = async () => {
      const seq = ++renderSeq;
      const query = searchInput.value;
      clearBtn.style.display = query ? "inline-flex" : "none";

      const hits = await this.plugin.indexer.searchExperiments(exps, query);
      if (seq !== renderSeq || !tableWrap.isConnected) return;

      tableWrap.empty();

      if (query.trim()) {
        matchBadge.setText(`${hits.length}/${exps.length}`);
        matchBadge.style.display = "inline-block";
      } else {
        matchBadge.style.display = "none";
      }

      if (hits.length === 0) {
        tableWrap.createDiv({ cls: "obeln-empty-hint", text: t(lang, "noMatchingRecords") });
        return;
      }

      const table = tableWrap.createEl("table", { cls: "obeln-mini-table" });
      const thead = table.createEl("thead");
      const trHead = thead.createEl("tr");
      trHead.createEl("th", { text: lang === "en" ? "Date" : "日期" });
      trHead.createEl("th", { text: lang === "en" ? "Experiment" : "实验记录" });
      trHead.createEl("th", {
        text: showStage
          ? lang === "en"
            ? "Stage"
            : "研究阶段"
          : lang === "en"
          ? "Project"
          : "所属课题",
      });
      trHead.createEl("th", { text: lang === "en" ? "Status" : "状态" });

      const tbody = table.createEl("tbody");
      for (const { exp, snippet } of hits) {
        const tr = tbody.createEl("tr");
        tr.createEl("td", { text: exp.date || "—" });
        const tdTitle = tr.createEl("td");
        const link = tdTitle.createEl("a", {
          cls: "obeln-table-link",
        });
        const displayTitle = `${exp.id ? exp.id + " · " : ""}${exp.title}`;
        if (query.trim()) {
          this.renderHighlightedText(link, displayTitle, query);
        } else {
          link.setText(displayTitle);
        }
        link.onclick = (e) => {
          e.preventDefault();
          this.openNoteByTarget(exp.filePath);
        };

        if (snippet) {
          const snippetEl = tdTitle.createDiv({ cls: "obeln-search-snippet" });
          this.renderHighlightedText(snippetEl, snippet, query);
        }

        tr.createEl("td", { text: (showStage ? exp.stage : exp.project) || "—" });
        const statusText =
          exp.status === "completed"
            ? t(lang, "statusCompleted")
            : exp.status === "analyzing"
            ? t(lang, "statusAnalyzing")
            : exp.status === "in_progress"
            ? t(lang, "statusInProgress")
            : t(lang, "statusPlanned");
        tr.createEl("td").createSpan({
          cls: `obeln-status-dot obeln-status-${exp.status}`,
          text: statusText,
        });
      }
    };

    searchInput.oninput = () => {
      this.ledgerSearchState.set(stateKey, searchInput.value);
      void renderTableRows();
    };

    clearBtn.onclick = () => {
      searchInput.value = "";
      this.ledgerSearchState.set(stateKey, "");
      void renderTableRows();
      searchInput.focus();
    };

    void renderTableRows();
  }
}

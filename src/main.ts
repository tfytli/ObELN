import { MarkdownView, Menu, Notice, normalizePath, Plugin, TAbstractFile, TFolder, WorkspaceLeaf } from "obsidian";
import { ObElnSettings } from "./types";
import { DEFAULT_SETTINGS } from "./settings/defaults";
import { DEFAULT_VENDOR_LOCATIONS } from "./core/vendors";
import { ObElnIndexer } from "./core/indexer";
import {
  createDefaultDashboardState,
  DashboardUIState,
  OBELN_DASHBOARD_VIEW_TYPE,
  ObElnDashboardView,
  renderObElnDashboard,
} from "./views/dashboardView";
import { NoteContextBarManager } from "./widgets/noteContextBar";
import { ObElnInlineSuggest } from "./widgets/inlineSuggest";
import { registerExperimentImagePasteHandler } from "./widgets/pasteArchiver";
import {
  CreateEquipmentModal,
  CreateExperimentModal,
  CreateProjectModal,
  CreateProtocolModal,
  CreateReagentModal,
  CreateSampleModal,
  InitVaultModal,
} from "./modals/createModals";
import {
  InsertProtocolModal,
  InsertResourceModal,
  LinkRawDataModal,
} from "./modals/insertModals";
import { MethodsExportModal } from "./modals/methodsExportModal";
import { formatEquipmentCitation, formatReagentCitation } from "./core/citation";
import { ObElnSettingTab } from "./settings/settingsTab";
import { t } from "./i18n";

export default class ObElnPlugin extends Plugin {
  settings!: ObElnSettings;
  indexer!: ObElnIndexer;
  contextBar!: NoteContextBarManager;
  private embeddedDashboards = new Set<{ el: HTMLElement; state: DashboardUIState }>();
  private recentProgressSaves = new Map<string, number>();

  async onload(): Promise<void> {
    await this.loadSettings();

    this.indexer = new ObElnIndexer(this.app, () => this.settings);
    this.contextBar = new NoteContextBarManager(this);

    // Register full-tab Dashboard & Kanban view
    this.registerView(
      OBELN_DASHBOARD_VIEW_TYPE,
      (leaf) => new ObElnDashboardView(leaf, this)
    );

    // Register embedded `obeln-dashboard` code block for 00-看板/看板.md
    this.registerMarkdownCodeBlockProcessor("obeln-dashboard", (_source, el) => {
      const state: DashboardUIState = createDefaultDashboardState();
      this.embeddedDashboards.add({ el, state });
      renderObElnDashboard(el, this, state);
    });

    // Left Ribbon Flask Icon
    this.addRibbonIcon("flask-conical", "ObELN Dashboard", () => {
      void this.activateDashboardView();
    });

    // Inline @ EditorSuggest + Experiment image paste archiver
    this.registerEditorSuggest(new ObElnInlineSuggest(this));
    registerExperimentImagePasteHandler(this);

    // Settings tab
    this.addSettingTab(new ObElnSettingTab(this.app, this));

    // Commands
    this.registerCommands();

    // Workspace & Metadata listeners for live bidirectional sync
    this.app.workspace.onLayoutReady(() => {
      this.contextBar.refreshAllMarkdownViews();
    });

    this.registerEvent(
      this.app.workspace.on("active-leaf-change", (leaf) => {
        if (leaf?.view instanceof MarkdownView) {
          this.contextBar.mountOnView(leaf.view);
        }
      })
    );

    this.registerEvent(
      this.app.workspace.on("layout-change", () => {
        this.contextBar.refreshAllMarkdownViews();
      })
    );

    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        const lastSave = this.recentProgressSaves.get(file.path);
        if (lastSave && Date.now() - lastSave < 1800) {
          this.contextBar.refreshAllMarkdownViews();
          return;
        }
        this.refreshAllViews();
      })
    );

    this.registerEvent(
      this.app.vault.on("delete", () => {
        this.refreshAllViews();
      })
    );

    // Folder context menu for quick templated creation
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        this.handleFolderContextMenu(menu, file);
      })
    );
  }

  onunload(): void {
    this.contextBar?.cleanupAll();
    this.embeddedDashboards.clear();
  }

  markProgressNoteSaved(
    filePath: string,
    newText: string,
    sourceTextarea?: HTMLTextAreaElement
  ): void {
    this.recentProgressSaves.set(filePath, Date.now());
    const allAreas = document.querySelectorAll<HTMLTextAreaElement>("textarea.obeln-progress-textarea");
    allAreas.forEach((ta) => {
      if (ta === sourceTextarea) return;
      if (ta.dataset.projectPath === filePath && document.activeElement !== ta) {
        ta.value = newText;
      }
    });
  }

  private hasActiveDashboardInput(container: HTMLElement): boolean {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !container.contains(active)) {
      return false;
    }
    return (
      active.classList.contains("obeln-progress-textarea") ||
      active.classList.contains("obeln-search-input")
    );
  }

  refreshAllViews(): void {
    this.contextBar.refreshAllMarkdownViews();
    for (const leaf of this.app.workspace.getLeavesOfType(OBELN_DASHBOARD_VIEW_TYPE)) {
      if (leaf.view instanceof ObElnDashboardView) {
        if (!this.hasActiveDashboardInput(leaf.view.contentEl)) {
          leaf.view.refresh();
        }
      }
    }
    for (const entry of Array.from(this.embeddedDashboards)) {
      if (!entry.el.isConnected) {
        this.embeddedDashboards.delete(entry);
      } else if (!this.hasActiveDashboardInput(entry.el)) {
        renderObElnDashboard(entry.el, this, entry.state);
      }
    }
  }

  async activateDashboardView(): Promise<void> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null = null;
    const leaves = workspace.getLeavesOfType(OBELN_DASHBOARD_VIEW_TYPE);

    if (leaves.length > 0) {
      leaf = leaves[0];
    } else {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({ type: OBELN_DASHBOARD_VIEW_TYPE, active: true });
    }
    workspace.revealLeaf(leaf);
  }

  private handleFolderContextMenu(menu: Menu, file: TAbstractFile): void {
    if (!(file instanceof TFolder)) return;

    const folderPath = normalizePath(file.path);
    const f = this.settings.folders;
    const lang = this.settings.language;

    const isSameOrUnder = (base: string): boolean => {
      const normBase = normalizePath(base);
      return Boolean(normBase) && (folderPath === normBase || folderPath.startsWith(`${normBase}/`));
    };

    if (isSameOrUnder(f.projects)) {
      menu.addItem((item) => {
        item
          .setTitle(`ObELN: ${t(lang, "newProject")}`)
          .setIcon("folder-kanban")
          .setSection("action-primary")
          .onClick(() =>
            new CreateProjectModal(this.app, this, { targetFolder: folderPath }).open()
          );
      });
      return;
    }

    if (isSameOrUnder(f.experiments)) {
      const expRoot = normalizePath(f.experiments);
      const customTarget = folderPath !== expRoot ? folderPath : undefined;
      menu.addItem((item) => {
        item
          .setTitle(`ObELN: ${t(lang, "newExperiment")}`)
          .setIcon("flask-conical")
          .setSection("action-primary")
          .onClick(() =>
            new CreateExperimentModal(this.app, this, { targetFolder: customTarget }).open()
          );
      });
      return;
    }

    if (isSameOrUnder(f.equipment)) {
      menu.addItem((item) => {
        item
          .setTitle(`ObELN: ${t(lang, "newEquipment")}`)
          .setIcon("cpu")
          .setSection("action-primary")
          .onClick(() =>
            new CreateEquipmentModal(this.app, this, { targetFolder: folderPath }).open()
          );
      });
      return;
    }

    if (isSameOrUnder(f.protocols)) {
      menu.addItem((item) => {
        item
          .setTitle(`ObELN: ${t(lang, "newProtocol")}`)
          .setIcon("list-checks")
          .setSection("action-primary")
          .onClick(() =>
            new CreateProtocolModal(this.app, this, { targetFolder: folderPath }).open()
          );
      });
      return;
    }

    if (isSameOrUnder(f.reagentsSamples)) {
      const rsRoot = normalizePath(f.reagentsSamples);
      const reagentFolder = this.indexer.getReagentFolderPath();
      const sampleFolder = this.indexer.getSampleFolderPath();
      const isReagentSub =
        folderPath !== rsRoot &&
        ((reagentFolder !== rsRoot && isSameOrUnder(reagentFolder)) ||
          /\/(试剂|抗体|reagents?|antibod(y|ies))(\/|$)/i.test(`/${folderPath}`));
      const isSampleSub =
        folderPath !== rsRoot &&
        ((sampleFolder !== rsRoot && isSameOrUnder(sampleFolder)) ||
          /\/(样本|samples?)(\/|$)/i.test(`/${folderPath}`));

      const addReagentItems = (targetFolder?: string) => {
        menu.addItem((item) => {
          item
            .setTitle(
              lang === "en"
                ? "ObELN: New Antibody"
                : "ObELN: 录入抗体 (Antibody)"
            )
            .setIcon("dna")
            .setSection("action-primary")
            .onClick(() =>
              new CreateReagentModal(this.app, this, {
                initialSubtype: "antibody",
                targetFolder,
              }).open()
            );
        });
        menu.addItem((item) => {
          item
            .setTitle(
              lang === "en"
                ? "ObELN: New General Reagent / Kit"
                : "ObELN: 录入通用试剂 / 试剂盒"
            )
            .setIcon("test-tube")
            .setSection("action-primary")
            .onClick(() =>
              new CreateReagentModal(this.app, this, {
                initialSubtype: "general",
                targetFolder,
              }).open()
            );
        });
      };

      const addSampleItem = (targetFolder?: string) => {
        menu.addItem((item) => {
          item
            .setTitle(`ObELN: ${t(lang, "newSample")}`)
            .setIcon("pipette")
            .setSection("action-primary")
            .onClick(() =>
              new CreateSampleModal(this.app, this, { targetFolder }).open()
            );
        });
      };

      if (isReagentSub) {
        addReagentItems(folderPath);
      } else if (isSampleSub) {
        addSampleItem(folderPath);
      } else {
        const customTarget =
          folderPath !== rsRoot ? folderPath : undefined;
        addReagentItems(customTarget);
        addSampleItem(customTarget);
      }
      return;
    }

    if (isSameOrUnder(f.dashboard)) {
      menu.addItem((item) => {
        item
          .setTitle(`ObELN: ${t(lang, "openDashboard")}`)
          .setIcon("layout-dashboard")
          .setSection("action-primary")
          .onClick(() => void this.activateDashboardView());
      });
    }
  }

  private registerCommands(): void {
    this.addCommand({
      id: "open-dashboard",
      name: "Open ObELN Dashboard & Kanban / 打开总览看板",
      callback: () => void this.activateDashboardView(),
    });

    this.addCommand({
      id: "init-vault",
      name: "Initialize ObELN Structure & Demo Data / 初始化目录与演示数据",
      callback: () => new InitVaultModal(this.app, this).open(),
    });

    this.addCommand({
      id: "new-experiment",
      name: "New Experiment Record / 新建实验记录",
      callback: () => new CreateExperimentModal(this.app, this).open(),
    });

    this.addCommand({
      id: "new-project",
      name: "New Project / 新建课题",
      callback: () => new CreateProjectModal(this.app, this).open(),
    });

    this.addCommand({
      id: "new-reagent",
      name: "New Reagent or Antibody / 录入试剂或抗体",
      callback: () => new CreateReagentModal(this.app, this).open(),
    });

    this.addCommand({
      id: "new-sample",
      name: "New Sample / 录入样本",
      callback: () => new CreateSampleModal(this.app, this).open(),
    });

    this.addCommand({
      id: "new-equipment",
      name: "New Equipment / 录入设备",
      callback: () => new CreateEquipmentModal(this.app, this).open(),
    });

    this.addCommand({
      id: "new-protocol",
      name: "New Protocol (SOP) / 录入标准步骤",
      callback: () => new CreateProtocolModal(this.app, this).open(),
    });

    this.addCommand({
      id: "insert-reagent-sample",
      name: "Insert Reagent, Antibody or Sample into Experiment / 实验插入试剂抗体或样本",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        const file = view?.file;
        const item = file ? this.indexer.getItemForFile(file) : null;
        if (!view || !file || !item || item.elnType !== "experiment" || item.locked) {
          return false;
        }
        if (!checking) {
          new InsertResourceModal(this.app, this, file, "reagent_sample", view.editor).open();
        }
        return true;
      },
    });

    this.addCommand({
      id: "insert-equipment",
      name: "Insert Equipment into Experiment / 实验插入设备",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        const file = view?.file;
        const item = file ? this.indexer.getItemForFile(file) : null;
        if (!view || !file || !item || item.elnType !== "experiment" || item.locked) {
          return false;
        }
        if (!checking) {
          new InsertResourceModal(this.app, this, file, "equipment", view.editor).open();
        }
        return true;
      },
    });

    this.addCommand({
      id: "insert-protocol",
      name: "Insert Protocol (SOP Snapshot) into Experiment / 实验插入标准步骤快照",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        const file = view?.file;
        const item = file ? this.indexer.getItemForFile(file) : null;
        if (!view || !file || !item || item.elnType !== "experiment" || item.locked) {
          return false;
        }
        if (!checking) {
          new InsertProtocolModal(this.app, this, file).open();
        }
        return true;
      },
    });

    this.addCommand({
      id: "register-output-sample",
      name: "Register Output Sample from Experiment / 登记当前实验新产出样本",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        const file = view?.file;
        const item = file ? this.indexer.getItemForFile(file) : null;
        if (!file || !item || item.elnType !== "experiment" || item.locked) {
          return false;
        }
        if (!checking) {
          new CreateSampleModal(this.app, this, {
            sourceExperimentFile: file,
            sourceExperimentItem: item,
          }).open();
        }
        return true;
      },
    });

    this.addCommand({
      id: "link-raw-data",
      name: "Link Raw Experimental Data (file:// or Vault) / 关联原始实验数据链接",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        const file = view?.file;
        const item = file ? this.indexer.getItemForFile(file) : null;
        if (!file || !item || item.elnType !== "experiment" || item.locked) {
          return false;
        }
        if (!checking) {
          new LinkRawDataModal(this.app, this, file, item.id).open();
        }
        return true;
      },
    });

    this.addCommand({
      id: "copy-current-citation",
      name: "Copy Paper Citation for Active Reagent/Antibody/Equipment / 一键复制当前条目论文引用",
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        const file = view?.file;
        const item = file ? this.indexer.getItemForFile(file) : null;
        if (!item || (item.elnType !== "reagent" && item.elnType !== "equipment")) {
          return false;
        }
        if (!checking) {
          const cite =
            item.elnType === "reagent"
              ? formatReagentCitation(item, this.settings.citation)
              : formatEquipmentCitation(item, this.settings.citation);
          void navigator.clipboard.writeText(cite);
          new Notice(`${t(this.settings.language, "copiedCitation")}${cite}`);
        }
        return true;
      },
    });

    this.addCommand({
      id: "export-methods",
      name: "Export Paper Citations & Materials and Methods / 导出论文材料与设备汇总清单",
      callback: () => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        const file = view?.file;
        const item = file ? this.indexer.getItemForFile(file) : null;
        if (item?.elnType === "project") {
          new MethodsExportModal(this.app, this, { project: item }).open();
        } else if (item?.elnType === "experiment") {
          new MethodsExportModal(this.app, this, { singleExperiment: item }).open();
        } else {
          new MethodsExportModal(this.app, this).open();
        }
      },
    });
  }

  async loadSettings(): Promise<void> {
    const loaded = (await this.loadData()) || {};
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...loaded,
      folders: { ...DEFAULT_SETTINGS.folders, ...(loaded.folders || {}) },
      prefixes: { ...DEFAULT_SETTINGS.prefixes, ...(loaded.prefixes || {}) },
      citation: { ...DEFAULT_SETTINGS.citation, ...(loaded.citation || {}) },
      vendorMemory: {
        ...DEFAULT_VENDOR_LOCATIONS,
        ...(loaded.vendorMemory || {}),
      },
      customFields: Array.isArray(loaded.customFields) ? loaded.customFields : [],
    };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}

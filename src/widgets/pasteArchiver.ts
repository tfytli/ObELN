import { Editor, MarkdownView, Notice, normalizePath } from "obsidian";
import type ObElnPlugin from "../main";
import { sanitizeFileName } from "../core/parser";

export function registerExperimentImagePasteHandler(plugin: ObElnPlugin): void {
  plugin.registerEvent(
    plugin.app.workspace.on(
      "editor-paste",
      async (evt: ClipboardEvent, editor: Editor, info: MarkdownView) => {
        if (!plugin.settings.folders.autoArchiveExperimentAttachments) return;
        const file = info.file;
        if (!file) return;

        const item = plugin.indexer.getItemForFile(file);
        if (!item || item.elnType !== "experiment") return;

        if (item.locked) {
          evt.preventDefault();
          new Notice(
            plugin.settings.language === "en"
              ? "Experiment is locked. Unlock to paste content."
              : "当前实验记录已归档锁定，请先点击顶部「解锁修订」后再编辑。"
          );
          return;
        }

        const clipboardFiles = evt.clipboardData?.files;
        if (!clipboardFiles || clipboardFiles.length === 0) return;

        const imageFiles: File[] = [];
        for (let i = 0; i < clipboardFiles.length; i++) {
          const f = clipboardFiles[i];
          if (f.type.startsWith("image/")) {
            imageFiles.push(f);
          }
        }
        if (imageFiles.length === 0) return;

        evt.preventDefault();
        const expIdFolder = sanitizeFileName(item.id || file.basename);
        const destFolder = normalizePath(
          `${plugin.settings.folders.attachments}/${expIdFolder}`
        );
        await plugin.indexer.ensureFolder(destFolder);

        const embeds: string[] = [];
        for (const img of imageFiles) {
          const ext = img.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
          const stamp = new Date()
            .toISOString()
            .replace(/[-:T]/g, "")
            .slice(0, 14);
          const fileName = `${expIdFolder}-result-${stamp}.${ext}`;
          const destPath = normalizePath(`${destFolder}/${fileName}`);
          const buf = await img.arrayBuffer();
          await plugin.app.vault.createBinary(destPath, buf);
          embeds.push(`![[${destPath}]]`);
        }

        editor.replaceSelection(embeds.join("\n"));
        new Notice(
          plugin.settings.language === "en"
            ? `Archived pasted result image(s) to ${destFolder}/`
            : `分析结果图已自动归档至 ${destFolder}/ 并嵌入正文`
        );
      }
    )
  );
}

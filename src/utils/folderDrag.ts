import { App, Notice, Platform, TFolder, normalizePath } from 'obsidian';
import { t } from '../translations';

/**
 * Dragging folders onto other folders (desktop). Sources: grid folder buttons/cards and
 * the Grid Explorer sidebar tree. Targets: the same, plus the breadcrumb. A folder drag
 * carries only this type (no text/plain), so file drop handlers never act on it.
 */
export const FOLDER_DRAG_MIME = 'application/x-ge-folder';

/** The folder being dragged right now; dragover cannot read the drag data itself. */
let draggedFolderPath: string | null = null;

export function isFolderDrag(event: DragEvent): boolean {
    return !!event.dataTransfer?.types.includes(FOLDER_DRAG_MIME);
}

function parentPathOf(path: string): string {
    const index = path.lastIndexOf('/');
    return index < 0 ? '/' : path.slice(0, index);
}

/** Whether the dragged folder may go into `targetPath`: not itself, its subtree or its current parent. */
export function canDropFolderInto(targetPath: string): boolean {
    const source = draggedFolderPath;
    if (!source) return false;
    const target = targetPath || '/';
    if (target === source || target.startsWith(`${source}/`)) return false;
    return parentPathOf(source) !== target;
}

export function makeFolderDraggable(el: HTMLElement, folder: TFolder) {
    if (!Platform.isDesktop || folder.isRoot()) return;
    el.setAttribute('draggable', 'true');
    el.addEventListener('dragstart', (event) => {
        if (!event.dataTransfer) return;
        event.stopPropagation();
        draggedFolderPath = folder.path;
        event.dataTransfer.setData(FOLDER_DRAG_MIME, folder.path);
        event.dataTransfer.effectAllowed = 'move';

        const preview = activeDocument.body.createDiv('ge-custom-drag-preview');
        preview.textContent = folder.name;
        event.dataTransfer.setDragImage(preview, 20, 20);
        window.setTimeout(() => preview.remove(), 0);
        el.addClass('ge-dragging');
    });
    el.addEventListener('dragend', () => {
        draggedFolderPath = null;
        el.removeClass('ge-dragging');
    });
}

/**
 * For a target's dragover: true when this is a folder drag (the caller stops there).
 * Marks a valid target and allows the drop; an invalid one shows "no drop".
 */
export function handleFolderDragOver(event: DragEvent, targetEl: HTMLElement, targetPath: string): boolean {
    if (!isFolderDrag(event)) return false;
    event.preventDefault();
    event.stopPropagation();
    const ok = canDropFolderInto(targetPath);
    if (event.dataTransfer) event.dataTransfer.dropEffect = ok ? 'move' : 'none';
    targetEl.toggleClass('ge-dragover', ok);
    return true;
}

/** For a target's drop: true when this was a folder drag (moved or refused); the caller stops there. */
export function handleFolderDrop(app: App, event: DragEvent, targetEl: HTMLElement, targetPath: string): boolean {
    if (!isFolderDrag(event)) return false;
    event.preventDefault();
    event.stopPropagation();
    targetEl.removeClass('ge-dragover');
    const sourcePath = event.dataTransfer?.getData(FOLDER_DRAG_MIME) || draggedFolderPath;
    draggedFolderPath = null;
    if (sourcePath) void moveFolderInto(app, sourcePath, targetPath);
    return true;
}

export async function moveFolderInto(app: App, sourcePath: string, targetPath: string): Promise<void> {
    const source = app.vault.getAbstractFileByPath(sourcePath);
    const target = app.vault.getAbstractFileByPath(targetPath || '/');
    if (!(source instanceof TFolder) || !(target instanceof TFolder) || source.isRoot()) return;
    if (target === source || target.path.startsWith(`${source.path}/`)) return;
    if (source.parent === target) return;

    const newPath = normalizePath(target.isRoot() ? source.name : `${target.path}/${source.name}`);
    if (app.vault.getAbstractFileByPath(newPath)) {
        new Notice(`${t('folder_already_exists')}: ${newPath}`);
        return;
    }
    try {
        // fileManager keeps links up to date, like a move in Obsidian's own file explorer.
        await app.fileManager.renameFile(source, newPath);
    } catch (error) {
        new Notice(`${t('failed_to_move_folder')}: ${source.name}`);
        console.error(`GridExplorer: failed to move folder ${source.path} to ${newPath}`, error);
    }
}

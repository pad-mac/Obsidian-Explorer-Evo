import { App, Menu, Notice, TFile, TFolder, getFrontMatterInfo, normalizePath, parseYaml } from 'obsidian';
import { t } from '../translations';
import {
    NativeBookmarkItem,
    getNativeBookmarkItems,
    getNativeBookmarksInstance,
    persistNativeBookmarks,
} from './bookmarkUtils';

function isFolderBookmarked(app: App, folderPath: string): boolean {
    const target = normalizePath(folderPath);
    const walk = (items: NativeBookmarkItem[]): boolean => items.some(item => {
        if (item?.type === 'folder' && item.path && normalizePath(item.path) === target) return true;
        return item?.type === 'group' && Array.isArray(item.items) ? walk(item.items) : false;
    });
    return walk(getNativeBookmarkItems(app));
}

/**
 * Bookmark a folder with Obsidian's own folder bookmark (the same entry the native
 * Bookmarks pane makes). The root bookmark home shows it as a folder card.
 */
export function bookmarkFolder(app: App, folderPath: string): void {
    const instance = getNativeBookmarksInstance(app);
    if (!instance) {
        new Notice(t('bookmarks_plugin_disabled'));
        return;
    }

    const folder = app.vault.getAbstractFileByPath(folderPath);
    if (!(folder instanceof TFolder) || folder.isRoot()) return;

    if (isFolderBookmarked(app, folder.path)) {
        new Notice(t('folder_already_bookmarked'));
        return;
    }

    try {
        const item: NativeBookmarkItem = { type: 'folder', path: folder.path, ctime: Date.now() };
        if (typeof instance.addItem === 'function') instance.addItem(item);
        else if (Array.isArray(instance.items)) instance.items.push(item);
        else return;
        persistNativeBookmarks(instance);
        new Notice(t('folder_bookmarked'));
    } catch (error) {
        console.error(`GridExplorer: failed to bookmark folder ${folder.path}`, error);
    }
}

/** Adds "Bookmark this folder" to a folder context menu (no-op for the vault root). */
export function addBookmarkFolderMenuItem(menu: Menu, app: App, folderPath: string): void {
    if (!folderPath || folderPath === '/') return;
    menu.addItem((item) => {
        item.setTitle(t('bookmark_this_folder'))
            .setIcon('bookmark-plus')
            .onClick(() => {
                bookmarkFolder(app, folderPath);
            });
    });
}

/**
 * Up to 3.7.3, "Bookmark this folder" made a redirect note in the vault root
 * (`type: folder`, `redirect: <path>`) and bookmarked that note. Replace each such
 * bookmark, in place (same group, position and title), with a native folder bookmark,
 * then move the redirect note to the trash, but only a note that holds nothing else
 * (no other properties, no body), that no other bookmark uses and that nothing links to.
 * Shortcut notes made on purpose with "New shortcut" are never bookmarked by this
 * plugin and are left alone unless they match all of the above exactly.
 */
export async function migrateFolderShortcutBookmarks(app: App): Promise<number> {
    const instance = getNativeBookmarksInstance(app);
    if (!instance || !Array.isArray(instance.items)) return 0;

    const candidates: { list: NativeBookmarkItem[]; index: number; file: TFile; folder: TFolder }[] = [];
    const walk = async (list: NativeBookmarkItem[]) => {
        for (let index = 0; index < list.length; index++) {
            const item = list[index];
            if (item?.type === 'group' && Array.isArray(item.items)) {
                await walk(item.items);
                continue;
            }
            if (item?.type !== 'file' || !item.path || item.path.includes('/')) continue;
            const file = app.vault.getAbstractFileByPath(item.path);
            if (!(file instanceof TFile) || file.extension !== 'md') continue;
            const folder = await readGeneratedFolderShortcut(app, file);
            if (folder) candidates.push({ list, index, file, folder });
        }
    };
    await walk(instance.items);
    if (candidates.length === 0) return 0;

    for (const { list, index, folder } of candidates) {
        const old = list[index];
        const replacement: NativeBookmarkItem = { type: 'folder', path: folder.path, ctime: old.ctime ?? Date.now() };
        if (old.title && old.title !== folder.name) replacement.title = old.title;
        list[index] = replacement;
    }
    persistNativeBookmarks(instance);

    // Remove the redirect notes that are now unused.
    const stillBookmarked = new Set<string>();
    const collect = (items: NativeBookmarkItem[]) => items.forEach(item => {
        if (item?.type === 'file' && item.path) stillBookmarked.add(item.path);
        else if (item?.type === 'group' && Array.isArray(item.items)) collect(item.items);
    });
    collect(instance.items);
    const linked = new Set<string>();
    for (const links of Object.values(app.metadataCache.resolvedLinks)) {
        for (const target of Object.keys(links)) linked.add(target);
    }
    for (const { file } of candidates) {
        if (stillBookmarked.has(file.path) || linked.has(file.path)) continue;
        try {
            // Always recoverable (system trash, else the vault's .trash), never a permanent delete,
            // whatever the "Deleted files" setting says.
            await app.vault.trash(file, true);
        } catch (error) {
            console.error(`GridExplorer: failed to remove old folder shortcut ${file.path}`, error);
        }
    }
    return candidates.length;
}

/** The folder a plugin-generated folder shortcut points to, or null for any other note. */
async function readGeneratedFolderShortcut(app: App, file: TFile): Promise<TFolder | null> {
    try {
        const content = await app.vault.read(file);
        const info = getFrontMatterInfo(content);
        if (!info.exists || content.slice(info.contentStart).trim() !== '') return null;
        const data: unknown = parseYaml(info.frontmatter);
        if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
        const record = data as Record<string, unknown>;
        const keys = Object.keys(record).sort().join(',');
        if (keys !== 'redirect,type' || record.type !== 'folder' || typeof record.redirect !== 'string') return null;
        const folder = app.vault.getAbstractFileByPath(normalizePath(record.redirect));
        return folder instanceof TFolder && !folder.isRoot() ? folder : null;
    } catch {
        return null;
    }
}

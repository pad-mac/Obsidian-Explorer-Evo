import { App, TFile, TFolder } from 'obsidian';

/** Drag type of a bookmark being reordered in the root home. */
export const BOOKMARK_DRAG_MIME = 'application/x-ge-bookmark';

export interface NativeBookmarkItem {
    type: string;
    path?: string;
    title?: string;
    items?: NativeBookmarkItem[];
    query?: string;
    url?: string;
    subpath?: string;
    ctime?: number;
}

interface NativeBookmarksInstance {
    items?: NativeBookmarkItem[];
    getBookmarks?: () => NativeBookmarkItem[];
    addItem?: (item: NativeBookmarkItem, parentGroup?: NativeBookmarkItem) => void;
    onItemsChanged?: (save?: boolean) => void;
    requestSave?: () => void;
    saveData?: () => void;
}

interface NativeBookmarksEntry {
    enabled?: boolean;
    instance?: NativeBookmarksInstance;
}

interface AppWithBookmarksInternal {
    internalPlugins?: {
        plugins?: {
            bookmarks?: NativeBookmarksEntry;
        };
    };
}

export function getNativeBookmarksInstance(app: App): NativeBookmarksInstance | null {
    const entry = (app as AppWithBookmarksInternal).internalPlugins?.plugins?.bookmarks;
    if (!entry?.enabled || !entry.instance) return null;
    return entry.instance;
}

export function getNativeBookmarkItems(app: App): NativeBookmarkItem[] {
    const instance = getNativeBookmarksInstance(app);
    if (!instance) return [];
    try {
        // instance.items is the canonical hierarchical tree used by the native Bookmarks UI.
        // getBookmarks() may return a flattened traversal on some Obsidian versions, which
        // would make grouped entries appear both at root and inside their groups.
        const items = instance.items ?? instance.getBookmarks?.() ?? [];
        return Array.isArray(items) ? items : [];
    } catch (error) {
        console.error('GridExplorer: failed to read native bookmarks', error);
        return [];
    }
}

export function persistNativeBookmarks(instance: NativeBookmarksInstance): void {
    if (typeof instance.onItemsChanged === 'function') {
        instance.onItemsChanged(true);
    } else if (typeof instance.requestSave === 'function') {
        instance.requestSave();
    } else if (typeof instance.saveData === 'function') {
        instance.saveData();
    }
}

export function resolveBookmarkedFile(app: App, item: NativeBookmarkItem): TFile | null {
    if (item.type !== 'file' || !item.path) return null;
    const file = app.vault.getAbstractFileByPath(item.path);
    return file instanceof TFile ? file : null;
}

export function resolveBookmarkedFolder(app: App, item: NativeBookmarkItem): TFolder | null {
    if (item.type !== 'folder' || !item.path) return null;
    const folder = app.vault.getAbstractFileByPath(item.path);
    return folder instanceof TFolder ? folder : null;
}

/** The root-level bookmark list, the one the native Bookmarks pane shows at its top. */
export function getNativeBookmarkRootList(app: App): NativeBookmarkItem[] | null {
    const instance = getNativeBookmarksInstance(app);
    if (!instance) return null;
    return Array.isArray(instance.items) ? instance.items : null;
}

function groupContains(group: NativeBookmarkItem, candidate: NativeBookmarkItem[]): boolean {
    if (!Array.isArray(group.items)) return false;
    if (group.items === candidate) return true;
    return group.items.some(child => child?.type === 'group' && groupContains(child, candidate));
}

/**
 * Move a bookmark (file, group or any other native item) to `targetList` at
 * `targetIndex`. Both lists must be arrays of the live native tree: the root
 * `instance.items` or some group's `items`. Moving a group into itself or into
 * one of its own descendants is refused.
 */
export function moveNativeBookmark(
    app: App,
    item: NativeBookmarkItem,
    sourceList: NativeBookmarkItem[],
    targetList: NativeBookmarkItem[],
    targetIndex: number,
): boolean {
    const instance = getNativeBookmarksInstance(app);
    if (!instance) return false;

    const sourceIndex = sourceList.indexOf(item);
    if (sourceIndex < 0) return false;
    if (item.type === 'group' && (item.items === targetList || groupContains(item, targetList))) return false;

    let insertAt = Math.max(0, Math.min(targetIndex, targetList.length));
    if (sourceList === targetList) {
        if (insertAt === sourceIndex || insertAt === sourceIndex + 1) return false; // no-op
        if (sourceIndex < insertAt) insertAt--;
    }

    try {
        sourceList.splice(sourceIndex, 1);
        targetList.splice(insertAt, 0, item);
        persistNativeBookmarks(instance);
        return true;
    } catch (error) {
        console.error('GridExplorer: failed to move native bookmark', error);
        return false;
    }
}

/** Every file path that appears anywhere in the native bookmark tree. */
export function getBookmarkedFilePaths(app: App): Set<string> {
    const paths = new Set<string>();
    const walk = (items: NativeBookmarkItem[]) => {
        for (const item of items) {
            if (item?.type === 'file' && item.path) paths.add(item.path);
            else if (item?.type === 'group' && Array.isArray(item.items)) walk(item.items);
        }
    };
    walk(getNativeBookmarkItems(app));
    return paths;
}

/** Set (or, with an empty title, clear) a bookmark's display title. */
export function renameNativeBookmark(app: App, item: NativeBookmarkItem, title: string): boolean {
    const instance = getNativeBookmarksInstance(app);
    if (!instance) return false;
    const trimmed = title.trim();
    if (trimmed) item.title = trimmed;
    else if (item.type === 'group') return false; // a group needs a name
    else delete item.title;
    persistNativeBookmarks(instance);
    return true;
}

/** Remove a bookmark (a group goes with everything in it) from `list`. */
export function removeNativeBookmark(app: App, item: NativeBookmarkItem, list: NativeBookmarkItem[]): boolean {
    const instance = getNativeBookmarksInstance(app);
    const index = list.indexOf(item);
    if (!instance || index < 0) return false;
    list.splice(index, 1);
    persistNativeBookmarks(instance);
    return true;
}

/** Remove a group but keep its bookmarks: they take the group's place in `list`. */
export function ungroupNativeBookmark(app: App, group: NativeBookmarkItem, list: NativeBookmarkItem[]): boolean {
    const instance = getNativeBookmarksInstance(app);
    const index = list.indexOf(group);
    if (!instance || index < 0 || group.type !== 'group') return false;
    list.splice(index, 1, ...(Array.isArray(group.items) ? group.items : []));
    persistNativeBookmarks(instance);
    return true;
}

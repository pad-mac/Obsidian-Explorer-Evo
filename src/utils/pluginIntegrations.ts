import { App, WorkspaceLeaf } from 'obsidian';
import { isCommunityPluginEnabled } from './createItemUtils';

/**
 * Optional integrations with sibling community plugins. Every check is soft:
 * a plugin that is missing, disabled or older than expected just hides the
 * matching Grid Explorer control.
 */

/** ZotFlow Evo's library browser (pad-mac/zotflow-evo). Upstream ZotFlow has no such view. */
const ZOTFLOW_PLUGIN_IDS = ['zotflow-evo', 'zotflow'];
const ZOTFLOW_PLUGIN_NAMES = ['ZotFlow Evo', 'ZotFlow'];
export const ZOTFLOW_LIBRARY_VIEW_TYPE = 'zotflow-evo-library';
/** The icon ZotFlow Evo uses for "Open Zotero library" (its ribbon button). */
export const ZOTFLOW_LIBRARY_ICON = 'library-big';

interface AppWithViewRegistry {
    viewRegistry?: {
        viewByType?: Record<string, unknown>;
    };
}

export function isZotflowLibraryAvailable(app: App): boolean {
    if (!isCommunityPluginEnabled(app, ZOTFLOW_PLUGIN_IDS, ZOTFLOW_PLUGIN_NAMES)) return false;
    const registry = (app as unknown as AppWithViewRegistry).viewRegistry?.viewByType;
    // Without the registry (an Obsidian internals change), trust the plugin check.
    return registry ? ZOTFLOW_LIBRARY_VIEW_TYPE in registry : true;
}

/** Open ZotFlow Evo's library browser in `leaf` itself (not in a new tab). */
export async function openZotflowLibraryInLeaf(leaf: WorkspaceLeaf): Promise<void> {
    await leaf.setViewState({ type: ZOTFLOW_LIBRARY_VIEW_TYPE, active: true });
}

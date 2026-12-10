import { App, Modal } from 'obsidian';
import { t } from '../translations';

/** A small yes/no dialog; `onConfirm` runs only on the confirm button. */
export class ConfirmModal extends Modal {
    constructor(app: App, private message: string, private confirmText: string, private onConfirm: () => void) {
        super(app);
    }

    onOpen() {
        this.contentEl.empty();
        this.contentEl.createEl('p', { text: this.message });
        const buttons = this.contentEl.createDiv('modal-button-container');
        const confirm = buttons.createEl('button', { text: this.confirmText, cls: 'mod-warning' });
        confirm.addEventListener('click', () => {
            this.close();
            this.onConfirm();
        });
        const cancel = buttons.createEl('button', { text: t('cancel') });
        cancel.addEventListener('click', () => this.close());
    }

    onClose() {
        this.contentEl.empty();
    }
}

export const supportsTelegramWebAppButton = (targetChatId: string): boolean => {
    const normalized = targetChatId.trim();
    // Telegram private user chat IDs are positive decimal IDs. Groups,
    // supergroups and channels use negative IDs, while @usernames are not
    // private-chat targets for web_app inline buttons.
    return /^[1-9]\d*$/.test(normalized);
}

const hasTelegramError = (error: unknown, pattern: RegExp): boolean => {
    if (!error || typeof error !== "object") return false;
    const candidate = error as {
        message?: unknown;
        response?: { description?: unknown };
    };
    const values = [candidate.message, candidate.response?.description];
    return values.some((value) => typeof value === "string" && pattern.test(value));
}

export const isTelegramButtonTypeInvalidError = (error: unknown): boolean =>
    hasTelegramError(error, /BUTTON_TYPE_INVALID/i);

type TelegramCopyCodeButton = { text: string; copy_text: { text: string } };

export const makeTelegramCopyCodeButton = (
    targetChatId: string,
    isBoundMailboxPush: boolean,
    label: string,
    extraction?: { type: string; result: unknown } | null
): TelegramCopyCodeButton | undefined => {
    if (!isBoundMailboxPush || !supportsTelegramWebAppButton(targetChatId) ||
        extraction?.type !== "auth_code" || typeof extraction.result !== "string") {
        return;
    }
    const code = extraction.result.trim();
    // Both extractors return bare numeric/alphanumeric codes. Do not copy
    // prose, a URL, or a malformed value even if classified as auth_code.
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,255}$/.test(code)) return;
    return { text: label, copy_text: { text: code } };
};

export const sendTelegramWithCopyCode = async <T>(
    button: TelegramCopyCodeButton | undefined,
    sendWithCopy: (button: TelegramCopyCodeButton) => Promise<T>,
    sendExisting: () => Promise<T>
): Promise<T> => {
    if (!button) return sendExisting();
    try {
        return await sendWithCopy(button);
    } catch (error) {
        if (!hasTelegramError(error, /BUTTON_(?:TYPE|COPY_TEXT)_INVALID/i)) {
            // Telegraf attaches the request body to its errors. Never forward
            // that payload to the caller's error logger.
            throw new Error("Telegram mail notification with a copy button failed");
        }
        return sendExisting();
    }
};

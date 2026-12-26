import assert from "node:assert/strict";
import test from "node:test";

import {
  isTelegramButtonTypeInvalidError,
  makeTelegramCopyCodeButton,
  sendTelegramWithCopyCode,
  supportsTelegramWebAppButton,
} from "../../../worker/src/telegram_api/target.ts";

test("web_app buttons are only enabled for positive private chat IDs", () => {
  assert.equal(supportsTelegramWebAppButton("256560990"), true);
  assert.equal(supportsTelegramWebAppButton(" 256560990 "), true);
  assert.equal(supportsTelegramWebAppButton("-1003771119521"), false);
  assert.equal(supportsTelegramWebAppButton("-123456"), false);
  assert.equal(supportsTelegramWebAppButton("@examplechannel"), false);
  assert.equal(supportsTelegramWebAppButton("0"), false);
});

test("detects Telegram BUTTON_TYPE_INVALID errors for safe fallback", () => {
  assert.equal(isTelegramButtonTypeInvalidError(new Error("400: Bad Request: BUTTON_TYPE_INVALID")), true);
  assert.equal(isTelegramButtonTypeInvalidError({ response: { description: "Bad Request: BUTTON_TYPE_INVALID" } }), true);
  assert.equal(isTelegramButtonTypeInvalidError(new Error("Forbidden: bot was blocked by the user")), false);
});

test("copies only the extracted code, preserving leading zeroes and case", () => {
  assert.deepEqual(makeTelegramCopyCodeButton("12345", true, "复制验证码", {
    type: "auth_code", result: "  00aB12  ", result_text: "Your code is 00aB12",
  }), { text: "复制验证码", copy_text: { text: "00aB12" } });
});

test("does not add a copy button to groups, channels, or global pushes", () => {
  const result = { type: "auth_code", result: "001234" };
  for (const target of ["-1000000001", "@channel", "0", "-12345"]) {
    assert.equal(makeTelegramCopyCodeButton(target, true, "Copy", result), undefined);
  }
  assert.equal(makeTelegramCopyCodeButton("12345", false, "Copy", result), undefined);
});

test("does not copy a link, malformed value, or absent code", () => {
  for (const extraction of [
    undefined, null, { type: "none", result: "" },
    { type: "auth_link", result: "https://example.test" },
    { type: "auth_code", result: "https://example.test" },
    { type: "auth_code", result: "" },
    { type: "auth_code", result: "OTP is 123456" },
    { type: "auth_code", result: "123\n456" },
    { type: "auth_code", result: 123456 },
    { type: "auth_code", result: "1".repeat(257) },
  ]) {
    assert.equal(makeTelegramCopyCodeButton("12345", true, "Copy", extraction), undefined);
  }
});

test("keeps the existing notification when a copy button is unavailable or rejected", async () => {
  const button = { text: "Copy", copy_text: { text: "001234" } };
  for (const invalid of ["BUTTON_COPY_TEXT_INVALID", "BUTTON_TYPE_INVALID"]) {
    const calls = [];
    const sendExisting = async () => calls.push("existing-notification");
    const sendWithCopy = async (sentButton) => {
      calls.push(sentButton);
      throw { response: { description: `Bad Request: ${invalid}` } };
    };
    await sendTelegramWithCopyCode(button, sendWithCopy, sendExisting);
    assert.deepEqual(calls, [button, "existing-notification"]);
    calls.length = 0;
    await sendTelegramWithCopyCode(undefined, sendWithCopy, sendExisting);
    assert.deepEqual(calls, ["existing-notification"]);
  }
});

test("does not resend successful or ambiguous deliveries, or expose the request payload", async () => {
  const button = { text: "Copy", copy_text: { text: "001234" } };
  const sendExisting = async () => assert.fail("unexpected duplicate send");
  const result = await sendTelegramWithCopyCode(button, async (sentButton) => sentButton, sendExisting);
  assert.deepEqual(result, button);
  await assert.rejects(sendTelegramWithCopyCode(button, async () => {
    throw { message: "upstream timeout", payload: button };
  }, sendExisting), error => {
    assert.equal(error.message, "Telegram mail notification with a copy button failed");
    assert.equal(error.payload, undefined);
    assert.equal(error.cause, undefined);
    return true;
  });
});

test("failed global recipient does not suppress other recipients or the bound-mailbox copy button", async () => {
  const { readFileSync } = await import("node:fs");
  const { stripTypeScriptTypes } = await import("node:module");
  const source = readFileSync(new URL("../../../worker/src/telegram_api/telegram.ts", import.meta.url), "utf8");
  const body = stripTypeScriptTypes(source.slice(source.indexOf("export async function sendMailToTelegram(")))
    .replace("export async function", "async function");
  const calls = [];
  const constants = { TG_KV_PREFIX: "bound", TG_KV_SETTINGS_KEY: "settings" };
  const settings = { enableGlobalMailPush: true, globalMailPushList: ["-101", "-102"], miniAppUrl: "https://example.com" };
  const msgs = { TgViewMailBtnMsg: "Read", TgCopyCodeBtnMsg: "Copy" };
  const bot = {
    telegram: {
      async sendMessage(id, mail, extra) {
        calls.push({ id, extra });
        if (id === "-101") throw new Error("chat not found");
      }
    }
  };
  const run = new Function("CONSTANTS", "newTelegramBot", "parseMail", "Markup", "supportsTelegramWebAppButton",
    "isTelegramButtonTypeInvalidError", "makeTelegramCopyCodeButton", "sendTelegramWithCopyCode", "getBooleanValue",
    "sendTelegramAttachments", "i18n", "getTgMessages", "console", body + "\nreturn sendMailToTelegram;")(
    constants, () => bot, async () => ({ mail: "Example" }),
    { button: { webApp: (text, url) => ({ text, web_app: { url } }) }, inlineKeyboard: buttons => ({ reply_markup: { inline_keyboard: [buttons] } }) },
    supportsTelegramWebAppButton, isTelegramButtonTypeInvalidError, makeTelegramCopyCodeButton, sendTelegramWithCopyCode,
    () => false, async () => {}, { getMessages: () => msgs }, async () => msgs, { error() {}, warn() {} });
  await run({ env: { TELEGRAM_BOT_TOKEN: "mock", KV: { get: async key => key === "settings" ? settings : "123" } } },
    "test@example.com", { parsedEmail: { attachments: [] } }, 11, { type: "auth_code", result: "001234" });
  assert.deepEqual(calls.map(call => call.id), ["-101", "-102", "123"]);
  assert.equal(calls[1].extra, undefined);
  assert.deepEqual(calls[2].extra.reply_markup.inline_keyboard[0].at(-1), { text: "Copy", copy_text: { text: "001234" } });
});

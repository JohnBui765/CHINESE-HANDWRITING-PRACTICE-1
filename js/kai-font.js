// The handwriting (楷体) font. The owner picks one of two, and the app uses it everywhere: the
// previews on both tabs and every PDF.
//   "kaiti": Windows' own KaiTi, read from this computer. It is never copied into the app or
//            the repo (Microsoft's licence); the browser lends it to the app while it runs.
//   "ukai":  the backup, AR PL UKai (fonts/ukai-cn.ttf), which ships with the app and works on
//            every device. It draws a few characters in the older Taiwan form (真 as 眞).
//
// Reading a font from the computer uses the browser's Local Font Access
// (window.queryLocalFonts). Only Chrome and Edge on a computer have it; Safari, Firefox and
// every iPhone browser do not. The first time, the browser asks the owner to allow it, and
// it only asks after a click, so asking happens in a click handler.

export const KAI_FONT_NAMES = { kaiti: 'KaiTi', ukai: 'UKai (backup)' };

// True when this browser can read fonts from the computer at all.
export function canReadComputerFonts() {
  return typeof window !== 'undefined' && typeof window.queryLocalFonts === 'function';
}

// "granted", "prompt" (not asked yet) or "denied". Some browsers can't tell: then "prompt".
export async function computerFontPermission() {
  try {
    const status = await navigator.permissions.query({ name: 'local-fonts' });
    return status.state;
  } catch {
    return 'prompt';
  }
}

// Windows names the font "KaiTi" (in Chinese 楷体). Returns its bytes, or null when this
// computer has no KaiTi. Throws when the owner did not allow it.
export async function readKaiTi() {
  const fonts = await window.queryLocalFonts();
  const kaiti = fonts.find(font => font.postscriptName === 'KaiTi')
    ?? fonts.find(font => font.fullName === 'KaiTi' || font.fullName === '楷体');
  if (!kaiti) return null;
  const blob = await kaiti.blob();
  return await blob.arrayBuffer();
}

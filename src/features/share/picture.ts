import { track } from "~/lib/analytics";
import { noteToast } from "~/ui/toast";
import { openShareSheet } from "./native-share";

// What Share's picture buttons do with the PNG: copy it, hand it to a
// phone's share sheet, or save it as a file where neither works. Each ends
// in one quiet toast, like Copy link.
// `sharePicture` says whether it did: a phone's share sheet says its own.

/** Saves the picture as a file, as the .ics download does. */
export async function downloadPicture(
  png: Promise<Blob>,
  fileName: string,
): Promise<void> {
  let blob: Blob;
  try {
    blob = await png;
  } catch {
    couldNotDraw();
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // After the click has handed the file off.
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
  noteToast(`Downloaded ${fileName}`, { id: "share" });
  track("share_picture_made", { via: "download" });
}

/**
 * Puts the picture on the clipboard, or saves it where the browser can't
 * copy pictures. Must run in the press itself: the ClipboardItem is made
 * before anything awaits, with the PNG still a promise, which Safari needs.
 */
export async function copyPicture(
  png: Promise<Blob>,
  fileName: string,
): Promise<void> {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
    await downloadPicture(png, fileName);
    return;
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
  } catch {
    // A blocked clipboard, or a picture that didn't draw: saving still works
    // for the first and says so for the second.
    await downloadPicture(png, fileName);
    return;
  }
  noteToast("Copied picture", { id: "share" });
  track("share_picture_made", { via: "clipboard" });
}

/**
 * Hands the picture to the share sheet. Must run in the press itself, so
 * the PNG has to be ready: Share draws it as the popover opens.
 */
export async function sharePicture(
  png: Blob,
  fileName: string,
  title: string,
): Promise<boolean> {
  const file = new File([png], fileName, { type: "image/png" });
  const result = await openShareSheet({ files: [file], title });
  if (result === "shared") track("share_picture_made", { via: "share-sheet" });
  if (result !== "failed") return false;
  await downloadPicture(Promise.resolve(png), fileName);
  return true;
}

function couldNotDraw() {
  noteToast(
    "Couldn't draw the picture in this browser. Copy the link instead.",
    {
      id: "share",
    },
  );
}

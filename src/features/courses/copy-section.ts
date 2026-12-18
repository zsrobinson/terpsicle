import type { CourseCode, SectionCode } from "~/core/schema";
import { copyText } from "~/features/share/clipboard";
import { noteToast } from "~/ui/toast";

/** For Testudo's registration form, which asks for the section by number. */
export async function copySectionNumber(
  courseCode: CourseCode,
  sectionCode: SectionCode,
): Promise<void> {
  if (await copyText(sectionCode))
    noteToast(`Copied ${courseCode}'s section number, ${sectionCode}`, {
      id: "clipboard",
    });
}

// What reports need from Chat (docs/MODERATION.md §6). Messages live in
// their course's CourseChat object, not D1, so the lookup, the reporter's
// hide and the room's go to the object named in the report's ref
// (`<termId>:<courseCode>:<id>`). Nobody reads chat reports (the owner,
// 2026-12-05): the object acts on them itself.
import { courseRoomId } from "~/core/schema";
import type { OwnerlessReportTarget } from "../moderation/reports";
import type { CourseChatNamespace } from "./course-chat";
import { parseChatTargetId } from "./moderation-handler";
import { recordAuthorCourse } from "./store";

export function chatReportTarget(
  namespace: CourseChatNamespace,
): OwnerlessReportTarget {
  const objectFor = (ref: string) => {
    const target = parseChatTargetId(ref);
    if (!target) return null;
    const stub = namespace.get(
      namespace.idFromName(courseRoomId(target.termId, target.courseCode)),
    );
    return { target, stub };
  };
  return {
    async find(_db, ref, reporterId) {
      const found = objectFor(ref);
      if (!found) return null;
      const item = await found.stub.reportTarget({
        ...found.target,
        reporterId,
      });
      return item ? { ...item, course: found.target.courseCode } : null;
    },
    async reported(db, ref, reporterId) {
      const found = objectFor(ref);
      if (!found) return null;
      // The object now keeps who reported, so account deletion must reach
      // it (src/server/auth/purge.ts), as it does for an author.
      await recordAuthorCourse(
        db,
        reporterId,
        found.target.termId,
        found.target.courseCode,
      );
      return found.stub.report({ ...found.target, reporterId });
    },
    async withdrawn(_db, ref, reporterId) {
      const found = objectFor(ref);
      return found
        ? found.stub.withdrawReport({ ...found.target, reporterId })
        : null;
    },
  };
}

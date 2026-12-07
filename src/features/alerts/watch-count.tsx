import { useQuery } from "@tanstack/react-query";
import { useAccount } from "~/features/auth/account-store";
import { seatWatchesQuery } from "~/state/query/seat-watches";

/**
 * Settings' Seat alerts row: how many sections you're watching, from the
 * list every bell reads; `fallback` until it answers. Settings loads it
 * after its first paint, since its first load carries none of the stores.
 */
export function WatchCountLine({ fallback }: { fallback: string }) {
  const on = useAccount(
    (s) => s.status === "signed-in" && s.flags.seatAlerts && s.user?.id != null,
  );
  const watches = useQuery({ ...seatWatchesQuery(), enabled: on }).data;
  if (watches === undefined) return <>{fallback}</>;
  if (watches.length === 0) return <>You're not watching any sections</>;
  const n = watches.length;
  return (
    <>
      Watching {n.toLocaleString("en-US")} {n === 1 ? "section" : "sections"}
    </>
  );
}

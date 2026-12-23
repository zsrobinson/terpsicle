import { Mark } from "./mark";
import { Wordmark } from "./wordmark";

/** The umbrella mark and the wordmark, for pages outside the app's shell. */
export function Logo() {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <Mark id="umbrella" size={20} label="Terpsicle" />
      <Wordmark />
    </div>
  );
}

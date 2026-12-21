import { EyeOff, LockKeyhole, MonitorSmartphone } from "lucide-react";
import type { ReactNode } from "react";
import { REPO_URL } from "~/core/schema";
import { PageHeader } from "~/ui/page-header";
import { PAGE_PROSE } from "~/ui/page-section";
import { WithTooltip } from "~/ui/tooltip";
import { ContactEmail } from "./contact-email";
import {
  LEGAL_UPDATED,
  LegalSection,
  NamedList,
  ProseLink,
  ProseOutsideLink,
} from "./legal";
import { SitePage } from "./site-page";

// `/privacy`: Google's OAuth consent screen links here, and brand
// verification checks that it loads (docs/V2.md §14). Written from the
// code, checked claim by claim on 2026-12-05 (the migrations, src/server,
// src/jobs, wrangler.jsonc): change it in the same PR as anything it
// describes, and move LEGAL_UPDATED with it. Short and plain, with nothing
// to accept (docs/decisions.md, "Privacy and terms: plain words, nothing to
// accept"). Never call the encryption end-to-end (CLAUDE.md).

/** The three lines at the top: the whole page, for people who read no more. */
const SUMMARY: readonly { icon: typeof EyeOff; text: string }[] = [
  {
    icon: MonitorSmartphone,
    text: "Without an account, everything you make stays in your browser.",
  },
  {
    icon: LockKeyhole,
    text: "Signed in, it syncs to your account, and most of it is encrypted with your account's own key.",
  },
  {
    icon: EyeOff,
    text: "We don't sell or share your data, and analytics are anonymous.",
  },
];

/** How long each thing is kept: one table, logs and backups included. */
const KEPT: readonly [what: string, howLong: string][] = [
  ["Schedules, four-year plans and settings", "Until you delete them"],
  ["Tasks you add in Todo", "Until you delete them, or 30 days after due"],
  [
    "Your ELMS link and its deadlines",
    "Until you disconnect; each deadline until 30 days after due",
  ],
  ["Seat watches", "Until you stop, or the term ends"],
  [
    "A device's push subscription",
    "Until you turn it off, or it stops working",
  ],
  ["Notifications in the bell", "30 days"],
  ["A record of what we sent you, without its words", "90 days"],
  ["A seat alert email's delivery record", "7 days"],
  ["Chat messages", "Until the room is deleted, 70 days after classes end"],
  ["A message's spam fingerprint", "1 hour"],
  ["A copy of a message waiting to be checked again", "About 10 minutes"],
  [
    "Who reported a message, so it stays hidden for them",
    "Until the room is deleted",
  ],
  [
    "The moderator's copy of a held or reported message",
    "30 days after it's decided",
  ],
  [
    "Reports and moderation decisions",
    "Kept; a report's sender becomes a random stand-in when their account is deleted",
  ],
  [
    "Feedback",
    "1 year; its screenshot 180 days, or 30 days after it's dealt with",
  ],
  ["Rate-limit counts", "About 2 days"],
  ["Staying signed in", "30 days after you last use Terpsicle"],
  ["The cookie with your UMD address", "400 days, or until you sign out"],
  ["Your account", "Until you delete it, then 7 days to change your mind"],
  ["Cloudflare's error logs", "Up to 7 days"],
  ["Database backups", "30 days"],
];

export function PrivacyPage() {
  return (
    <SitePage layout="text">
      <PageHeader
        size="reading"
        title="Privacy"
        status={`Last updated ${LEGAL_UPDATED}`}
      />
      <article className="flex flex-col gap-8">
        <div className="flex flex-col gap-4">
          <p className={PAGE_PROSE}>
            What Terpsicle keeps about you, why, who else handles it, how long
            it stays and how to delete it.
          </p>
          <ul aria-label="In short" className="flex flex-col gap-2">
            {SUMMARY.map(({ icon: Icon, text }) => (
              <li key={text} className={`flex gap-3 ${PAGE_PROSE}`}>
                <Icon
                  size={16}
                  aria-hidden="true"
                  className="mt-1 shrink-0 text-muted"
                />
                {text}
              </li>
            ))}
          </ul>
        </div>

        <LegalSection title="Without an account">
          <p>
            Schedule and Plan work without an account. Your schedules, blocks,
            four-year plans and settings stay in your browser, and nothing about
            them reaches us. Loading courses, seats and ratings doesn't tell us
            who you are.
          </p>
          <p>
            A transcript you paste into Plan is read in your browser and never
            sent to us. Only the courses you import are kept; your name, UID and
            birth date aren't kept anywhere.
          </p>
        </LegalSection>

        <LegalSection title="Signing in">
          <p>
            You sign in with your UMD Google account. Google gives us your name,
            your UMD email address and an ID for your Google account, and we
            keep those and when you last signed in. We don't keep your photo,
            and we never get your mail, files or password.
          </p>
          <p>
            Three cookies, none for ads or tracking: one keeps you signed in,
            one lasts 10 minutes while Google answers, and one remembers which
            UMD address you used so Google can suggest it next time.
          </p>
        </LegalSection>

        <LegalSection title="What syncs, and how it's protected">
          <p>
            Signed in, your schedules and blocks, four-year plans (with any
            grades you imported), settings and Todo tasks sync to your account.
            Nobody else can see them. They're encrypted (AES-256-GCM) with a key
            made for your account alone and stored apart from them, and deleting
            your account destroys the key.
          </p>
          <p>
            It isn't end-to-end encryption: our server can open your data. It
            does so to send it back to you, and for three features: Chat finds
            your rooms from your schedules, your calendar feed lists your
            classes and deadlines, and Due tomorrow names tomorrow's tasks in
            its notification.
          </p>
          <p>
            A few things stay unencrypted so features can use them: once you've
            opened Chat, your main schedule's sections, which terms you have
            schedules in, the days your tasks are due (their titles, courses and
            times are encrypted), when your ELMS deadlines are due (their
            titles, courses and links are encrypted), what you've checked off or
            hidden in Todo, and your notification settings.
          </p>
        </LegalSection>

        <LegalSection title="What you share">
          <p>
            <Lead>Chat</Lead> shows your name and initials to the other students
            in a room. Your rooms come from your main schedule and any course
            chat you follow. Until you open a room, nobody sees you in it.
            Messages are stored, not encrypted, so a room keeps its history; a
            term's rooms go read-only 10 days after classes end and are deleted
            60 days after that.
          </p>
          <p>
            An automated model (Meta's Llama, run on Cloudflare) checks each
            message, and one that breaks the rules isn't posted. No person
            reviews them. If the check can't run, a message goes out on simpler
            rules and is checked again within minutes. Reporting a message hides
            it for you, and enough reports hide it from the room; nobody sees
            who reported it. To catch one message posted across many courses, we
            keep a fingerprint of it (which can't be turned back into words)
            with its sender, course and time, for an hour.
          </p>
          <p>
            <Lead>A share link</Lead> carries a copy of your schedule or
            four-year plan inside the link. We don't keep it, but anyone with
            the link can see it.
          </p>
        </LegalSection>

        <LegalSection title="Notifications, Todo and your calendar feed">
          <p>
            To tell you a seat opened, someone mentioned or replied to you, or
            something's due tomorrow, we keep your seat watches, notification
            settings, email address and each device's push subscription (with a
            label like "iPhone · Safari"). Which sections you watch, where each
            device's notifications go and the words in your notifications inbox
            are encrypted with your account's key. Push messages pass through
            your browser maker's push service, encrypted for your device.
          </p>
          <p>
            If you connect ELMS, we keep your calendar link, encrypted with a
            server key rather than your account's, and check it every 20 minutes
            while you use Todo (every 6 hours otherwise). We keep what it lists:
            titles, courses, due dates and links, all but the dates encrypted
            with your account's key. Never your grades, submissions or password,
            and we never sign in to ELMS for you. Disconnecting deletes the link
            and its deadlines at once. A calendar file you add instead is read
            in your browser.
          </p>
          <p>
            Your calendar feed is a private link your calendar app fetches
            without signing in, so anyone with it can see those dates. We keep a
            one-way hash of it to recognize it; "Make a new link" in Settings
            stops the old one at once.
          </p>
        </LegalSection>

        <LegalSection title="Analytics and feedback">
          <p>
            PostHog counts visits without cookies or saving anything in your
            browser. To count you once a day, it makes an anonymous ID from your
            IP address and the details your browser sends about its type and
            version. It removes the address and the original browser details
            before saving the count. The ID changes every day.
          </p>
          <p>
            We see which parts of Terpsicle people use, how fast pages load and
            where errors happen. These counts never include what you type or
            link to your account. Nothing records your screen. Our server sends
            counts too, like how many seat alerts went out, never who.
          </p>
          <p>
            "Send feedback" sends what you write and, unless you turn them off,
            what you were doing (the page, your open schedule with its block
            labels, your settings, your browser and the last 50 or so things you
            did) and a screenshot with names, messages and block labels blacked
            out. It isn't linked to you unless you ask for a reply by email, and
            Undo takes it back right after sending. To group similar feedback,
            we send its words, and only its words, to a model on Cloudflare.
          </p>
        </LegalSection>

        <LegalSection title="Who else handles your data">
          <p>Only these, and only to run Terpsicle. We never sell your data.</p>
          <NamedList
            items={[
              {
                name: "Cloudflare",
                children:
                  "hosts Terpsicle: its servers, database, storage, AI models and email. Like any host, it sees your IP address. We don't keep it: our rate limits count a one-way hash of it, except /mcp's, which Cloudflare counts by address. Its logs, kept up to 7 days, hold Terpsicle's own error messages, never the addresses of the pages you open.",
              },
              {
                name: "Google",
                children: "signs you in.",
              },
              {
                name: "PostHog",
                children:
                  "counts visits anonymously. It briefly uses your IP address and browser details to make the daily ID.",
              },
              {
                name: "Push services",
                children:
                  "Apple's, Google's, Mozilla's or Microsoft's, depending on your browser, deliver push notifications.",
              },
              {
                name: "ELMS",
                children:
                  "if you connect it, our server fetches your calendar with your link.",
              },
              {
                name: "PlanetTerp",
                children:
                  "our server copies its public ratings, reviews and grades each night. It gets nothing about you.",
              },
              {
                name: "AI apps",
                children:
                  "can read Terpsicle's public course data at /mcp. What they ask about isn't kept or tied to anyone. An app you let use your account at the same address after you sign in (you choose it on a page that says what it may do) reads and changes what you allowed, never your grades; we keep which app, what you allowed and when it was last used, with its keys stored only as hashes, until you disconnect it in Settings or delete your account. What it does with your data is up to that app.",
              },
            ]}
          />
        </LegalSection>

        <LegalSection title="How long we keep things">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-hairline border-b">
                <th scope="col" className={HEAD_CELL}>
                  What
                </th>
                <th scope="col" className={HEAD_CELL}>
                  How long
                </th>
              </tr>
            </thead>
            <tbody>
              {KEPT.map(([what, howLong]) => (
                <tr
                  key={what}
                  className="border-hairline border-b last:border-b-0"
                >
                  <th
                    scope="row"
                    className="w-1/2 py-2 pr-4 text-left align-top font-normal text-fg"
                  >
                    {what}
                  </th>
                  <td className="py-2 align-top text-muted">{howLong}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Cloudflare's backups can put our database and Chat's messages back
            as they were at any moment in the last 30 days, so something you
            delete stays in them until it rolls off.
          </p>
        </LegalSection>

        <LegalSection title="Download or delete your data">
          <p>
            Under Your data in{" "}
            <ProseLink
              to="/settings/your-data"
              tooltip="Download your data, or delete your account"
            >
              Settings
            </ProseLink>
            , you can download everything as one file: your schedules, four-year
            plans with grades and settings, and signed in, your Todo tasks, seat
            watches, notification settings, class chats with the messages you
            wrote, and any reviews you wrote here.
          </p>
          <p>
            You can delete your account there too. It signs you out everywhere
            and waits 7 days in case you change your mind: signing in keeps it.
            Then we delete your profile, synced data, Todo tasks and ELMS link,
            seat watches, notifications and their settings, chat messages and
            calendar feed, and your account's key, so nothing encrypted can be
            read again. Plans in your browser stay until you remove them.
            Feedback you sent stays with no name on it.
          </p>
        </LegalSection>

        <LegalSection title="Questions">
          <p>
            Terpsicle is open source, so you don't have to take this page's word
            for it:{" "}
            <ProseOutsideLink
              href={REPO_URL}
              tooltip="Terpsicle's code on GitHub. Opens in a new tab."
            >
              the code
            </ProseOutsideLink>{" "}
            does what it says. When what we keep changes, this page and its date
            change too.{" "}
            <ProseLink
              to="/terms"
              tooltip="How Terpsicle works, in plain words"
            >
              Terms
            </ProseLink>{" "}
            says how the rest works. For a question about your data, or to have
            it deleted:
          </p>
          <ContactEmail Tooltip={WithTooltip} />
        </LegalSection>
      </article>
    </SitePage>
  );
}

const HEAD_CELL = "py-2 pr-4 text-left font-normal text-muted";

/** A paragraph's subject, in the page's ink: "Chat". */
function Lead({ children }: { children: ReactNode }) {
  return <span className="font-medium text-fg">{children}</span>;
}

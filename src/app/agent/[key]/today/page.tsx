import Link from "next/link";
import { getSettings, touchSetting } from "@/lib/services/settings";
import { instinctQueue, listQueue } from "@/lib/services/actions";
import { ACTION_LABEL, CHANNEL_LABEL } from "@/lib/constants";
import { actorForKey } from "@/lib/actors";
import { Flash, H1, shortId, Submit } from "../../ui";
import { markSent, skipTask } from "../actions";

export default async function Today({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ msg?: string; err?: string }>;
}) {
  const { key } = await params;
  const sp = await searchParams;
  const actor = actorForKey(key)!;
  const s = await getSettings();
  if (actor === "instinct") await touchSetting("instinctLastCheckedAt", new Date().toISOString());

  const { tasks, linkedinSentToday, waitingApproval } =
    actor === "instinct"
      ? await instinctQueue(s.instinctMode, s.linkedinDailyLimit)
      : { tasks: await listQueue({ assignee: actor }), linkedinSentToday: 0, waitingApproval: 0 };

  return (
    <main>
      <Flash msg={sp.msg} err={sp.err} />
      <H1>Send: {tasks.length} approved task{tasks.length === 1 ? "" : "s"}</H1>
      <p className="text-zinc-600">
        LinkedIn sent today: {linkedinSentToday} of {s.linkedinDailyLimit}.
        {waitingApproval > 0 && ` ${waitingApproval} more are waiting for the team to approve.`}
        {s.automationPaused && " Automation is paused by the team; only work tasks already listed."}
      </p>

      {tasks.length === 0 && <p className="mt-6 rounded border border-zinc-300 p-4">Nothing to do right now. Check for replies, then look for new leads.</p>}

      <ol className="mt-6 space-y-6">
        {tasks.map(({ action: a, lead: l, company: c }, i) => (
          <li key={a.id} id={shortId(a.id)} className="rounded border border-zinc-400 p-4">
            <p className="text-sm text-zinc-500">
              #{i + 1} · Task {shortId(a.id)} · {ACTION_LABEL[a.type] ?? a.type} · via <b>{CHANNEL_LABEL[a.channel ?? ""] ?? a.channel ?? "any"}</b>
            </p>
            <p className="mt-1 text-lg font-bold">
              {l.fullName}
              {l.title ? `, ${l.title}` : ""}
              {c ? ` at ${c.name}` : ""}
            </p>
            <ul className="mt-1 text-sm">
              {l.linkedinUrl && (
                <li>
                  LinkedIn: <a className="text-blue-700 underline" href={l.linkedinUrl}>{l.linkedinUrl}</a>
                </li>
              )}
              {l.email && <li>Email: {l.email}</li>}
              {l.phone && <li>Phone: {l.phone}</li>}
              {c?.domain && <li>Website: {c.domain}</li>}
            </ul>
            {(a.reason || l.whyRelevant) && <p className="mt-2"><b>Why:</b> {l.whyRelevant ?? a.reason}</p>}
            {l.pitchAngle && <p className="mt-1"><b>Pitch:</b> {l.pitchAngle}</p>}
            {a.batch && <p className="mt-1 text-sm text-zinc-500">Batch: {a.batch}</p>}
            <p className="mt-1 text-sm">
              <Link className="text-blue-700 underline" href={`/agent/${key}/lead?id=${l.id}`}>Full history for {l.fullName}</Link>
            </p>

            <form action={markSent} className="mt-3">
              <input type="hidden" name="key" value={key} />
              <input type="hidden" name="actionId" value={a.id} />
              <input type="hidden" name="leadId" value={l.id} />
              <input type="hidden" name="channel" value={a.channel ?? "linkedin"} />
              <input type="hidden" name="name" value={l.fullName} />
              <input type="hidden" name="kind" value={a.type === "connect" ? "connection_request" : "message"} />
              {a.channel === "email" && (
                <label className="mb-2 block font-medium">
                  Subject:
                  <input name="subject" defaultValue={a.approvedSubject ?? a.subject ?? ""} className="mt-1 w-full rounded border border-zinc-400 px-2 py-1.5" />
                </label>
              )}
              <label className="block font-medium">
                {a.type === "connect"
                  ? (a.approvedDraft ?? a.draft)
                    ? "Approved note. Send the connection request with exactly this note:"
                    : "Approved: send the connection request with no note."
                  : "Approved message. Send exactly this, then press Sent:"}
                <textarea name="content" rows={5} defaultValue={a.approvedDraft ?? a.draft ?? ""} className="mt-1 w-full rounded border border-zinc-400 px-2 py-1.5" />
              </label>
              {a.type === "connect" && (
                <fieldset className="mt-2 text-sm">
                  <legend className="font-medium">What did you send?</legend>
                  <label className="mr-4"><input type="radio" name="withNote" value="yes" defaultChecked={Boolean(a.approvedDraft ?? a.draft)} /> Request with the note</label>
                  <label><input type="radio" name="withNote" value="no" defaultChecked={!(a.approvedDraft ?? a.draft)} /> Request without a note</label>
                </fieldset>
              )}
              <label className="mt-2 block text-sm font-medium">
                When did you send it? (Pacific time; leave blank if just now)
                <input type="datetime-local" name="occurredAt" className="mt-1 block rounded border border-zinc-400 px-2 py-1" />
              </label>
              <p className="mt-1 text-xs text-zinc-500">If you changed the text, paste what you actually sent; the team will see it differs from what they approved.</p>
              <div className="mt-2"><Submit>{a.type === "connect" ? "Request sent" : "Sent"}</Submit></div>
            </form>
            <form action={skipTask} className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="key" value={key} />
              <input type="hidden" name="actionId" value={a.id} />
              <input type="hidden" name="name" value={l.fullName} />
              <label className="flex-1">
                <span className="text-sm">Or skip, with a reason:</span>
                <input name="reason" placeholder="e.g. profile not found, already talking" className="mt-1 w-full rounded border border-zinc-400 px-2 py-1.5" />
              </label>
              <Submit tone="secondary">Skip</Submit>
            </form>
          </li>
        ))}
      </ol>
    </main>
  );
}

import { useState } from "react";
import {
  saveSproutChannels,
  sproutErrorMessage,
  sproutProfileLabel,
  sproutSyncNow,
  sproutSyncSentence,
  useSprout,
  type SproutChannelMapping,
} from "../sprout";

type Props = {
  // Channels in use on the Social calendar, offered when linking profiles.
  channels: string[];
};

// Settings → Sprout Social, for admins: check the connection to the Sprout
// account and say which of its profiles each channel goes to.
export function SproutSettingsSection({ channels }: Props) {
  const { status, mappings, error } = useSprout(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [newChannel, setNewChannel] = useState("");
  const [newGroupId, setNewGroupId] = useState("");
  const [newProfileIds, setNewProfileIds] = useState<number[]>([]);

  const connected = status?.connected === true;
  const profiles = status?.profiles ?? [];
  const groups = status?.groups ?? [];
  const groupId = Number(newGroupId) || 0;
  const groupProfiles = profiles.filter((p) => p.groups.includes(groupId));

  async function run(key: string, op: () => Promise<string | void>) {
    setBusy(key);
    setNote(null);
    try {
      const text = await op();
      if (text) setNote({ text, bad: false });
    } catch (err) {
      setNote({ text: sproutErrorMessage(err), bad: true });
    } finally {
      setBusy(null);
    }
  }

  function saveChannels(next: SproutChannelMapping[]) {
    void run("channels", () => saveSproutChannels(next));
  }

  function addChannel() {
    const channel = newChannel.trim();
    if (!channel || !groupId || newProfileIds.length === 0) return;
    const others = mappings.filter((m) => m.channel.trim().toLowerCase() !== channel.toLowerCase());
    saveChannels([...others, { channel, groupId, profileIds: newProfileIds }]);
    setNewChannel("");
    setNewGroupId("");
    setNewProfileIds([]);
  }

  const unlinkedChannels = channels.filter(
    (c) => !mappings.some((m) => m.channel.trim().toLowerCase() === c.trim().toLowerCase()),
  );

  return (
    <section className="modal-section li-settings">
      <h3>Sprout Social</h3>
      <p className="muted small">
        Lets admins send Social calendar posts to Sprout as drafts, and brings the published posts on each
        linked profile, with their results, back into the calendar's Performance tab every night. Sprout
        only lets posts be created as drafts, so someone still approves or schedules them there.
      </p>

      {error ? (
        <p className="field-hint warn">
          The Sprout status couldn't be read ({error}). The Firestore rules for the Sprout collections
          probably haven't been deployed yet.
        </p>
      ) : status === null ? (
        <p className="muted small">Checking the connection…</p>
      ) : connected ? (
        <p className="muted small">
          Connected to <strong>{status.customerName}</strong>, with {profiles.length} profile
          {profiles.length === 1 ? "" : "s"} in {groups.length} group{groups.length === 1 ? "" : "s"}.
        </p>
      ) : (
        <p className="muted small">
          Not connected. In Sprout, someone with the API Permissions permission generates an API token
          under Settings → Global Features → API. Store it as the <code>SPROUT_API_TOKEN</code> secret,
          deploy the functions, then check the connection here.
        </p>
      )}

      {!error && connected && (
        <>
          <h4 className="li-subhead">Channels and profiles</h4>
          {mappings.length === 0 ? (
            <p className="muted small">No channel is linked to a Sprout profile yet.</p>
          ) : (
            <ul className="li-mappings">
              {mappings.map((m) => {
                const group = groups.find((g) => g.id === m.groupId);
                const names = m.profileIds.map((id) => {
                  const p = profiles.find((x) => x.id === id);
                  return p ? sproutProfileLabel(p) : `profile ${id} (no longer in Sprout)`;
                });
                return (
                  <li key={m.channel}>
                    <span>
                      <strong>{m.channel}</strong> goes to {names.join(", ")}
                      <span className="muted"> in {group?.name ?? `group ${m.groupId}`}</span>
                    </span>
                    {channels.length > 0 &&
                      !channels.some((c) => c.trim().toLowerCase() === m.channel.trim().toLowerCase()) && (
                        <span className="field-hint warn">
                          the calendar has no "{m.channel}" channel yet; it appears once a post uses it
                        </span>
                      )}
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => saveChannels(mappings.filter((x) => x !== m))}
                      disabled={busy !== null}
                    >
                      Unlink
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="li-add">
            <input
              list="sprout-channel-options"
              value={newChannel}
              onChange={(e) => setNewChannel(e.target.value)}
              placeholder="Channel, e.g. e2open"
              aria-label="Channel"
            />
            <datalist id="sprout-channel-options">
              {unlinkedChannels.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <select
              value={newGroupId}
              onChange={(e) => {
                setNewGroupId(e.target.value);
                setNewProfileIds([]);
              }}
              aria-label="Sprout group"
            >
              <option value="">Sprout group…</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-mini"
              onClick={addChannel}
              disabled={busy !== null || !newChannel.trim() || !groupId || newProfileIds.length === 0}
            >
              Link
            </button>
          </div>
          {groupId > 0 &&
            (groupProfiles.length === 0 ? (
              <p className="field-hint">That group has no profiles.</p>
            ) : (
              <div className="sprout-profile-picks" role="group" aria-label="Profiles in the group">
                {groupProfiles.map((p) => (
                  <label key={p.id} className="soc-check">
                    <input
                      type="checkbox"
                      checked={newProfileIds.includes(p.id)}
                      onChange={(e) =>
                        setNewProfileIds((ids) =>
                          e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id),
                        )
                      }
                    />
                    <span>{sproutProfileLabel(p)}</span>
                  </label>
                ))}
              </div>
            ))}
          <p className="field-hint">
            Pick the channel, the Sprout group, then the profiles in it. Linking a channel again replaces
            its profiles.
          </p>

          <p className="muted small">
            {status.lastSyncAt
              ? `Last read ${new Date(status.lastSyncAt).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}${status.lastSyncPosts !== undefined ? `, ${status.lastSyncPosts} posts` : ""}.`
              : "Posts haven't been read yet."}{" "}
            They're read every night at 4am Sydney time, or now.
          </p>
        </>
      )}
      {!error && status !== null && status.lastSyncError && (
        <p className="field-hint warn">{status.lastSyncError}</p>
      )}

      {note && (
        <p className={note.bad ? "soc-publish-error" : "soc-publish-note"} role={note.bad ? "alert" : "status"}>
          {note.text}
        </p>
      )}

      {!error && status !== null && (
        <div className="section-actions">
          <button
            className={connected ? "btn btn-secondary" : "primary"}
            disabled={busy !== null}
            onClick={() => void run("sync", async () => sproutSyncSentence(await sproutSyncNow()))}
          >
            {busy === "sync" ? "Reading Sprout…" : connected ? "Read posts now" : "Check the connection"}
          </button>
        </div>
      )}
    </section>
  );
}

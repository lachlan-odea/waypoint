// Helpers for the file links on a project's Links tab (ProjectFile in
// types.ts).

// The address someone typed, as a link that's safe to put in an href: a
// bare "contoso.sharepoint.com/…" gets https://, and anything that isn't a
// web address (javascript:, file:, a stray word) comes back as "".
export function fileUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    // "mailto:someone@example.com" would otherwise read as a sign-in name.
    if (url.username || url.password) return "";
    // "report" alone parses as a host; a real one has a dot (or is localhost).
    if (!url.hostname.includes(".") && url.hostname !== "localhost") return "";
    return url.href;
  } catch {
    return "";
  }
}

// The host, for the line under a file's name: "contoso.sharepoint.com".
export function fileHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "link";
  }
}

// The name to show when none was typed: the file name off the end of the
// address if it has one, otherwise the host.
export function fileNameFrom(url: string): string {
  try {
    const u = new URL(url);
    const last = u.pathname.split("/").filter(Boolean).pop() ?? "";
    const name = decodeURIComponent(last);
    if (/\.[a-z0-9]{2,5}$/i.test(name)) return name.slice(0, 80);
  } catch {
    // fall through to the host
  }
  return fileHost(url);
}

export function newFileId(): string {
  return `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

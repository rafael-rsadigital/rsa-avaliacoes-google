const BUCKET = "links-fotos";
const PATH = "voice-profiles.json";
function base() { return String(process.env.SUPABASE_URL || "").replace(/\/$/, ""); }
function key() { return process.env.SUPABASE_SERVICE_ROLE_KEY || ""; }
export async function getVoiceProfiles(ownerId) {
  try {
    const response = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + PATH, {
      headers: { Authorization: "Bearer " + key(), apikey: key() }, cache: "no-store"
    });
    if (!response.ok) return {};
    const data = await response.json().catch(() => ({}));
    const all = data && typeof data === "object" ? data : {};
    if (!ownerId) return Object.fromEntries(Object.entries(all).filter(([k]) => !k.includes("::")));
    const prefix = ownerId + "::";
    return Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith(prefix)).map(([k,v]) => [k.slice(prefix.length), v]));
  } catch { return {}; }
}
export async function saveVoiceProfile(locationName, profile, ownerId) {
  const raw = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + PATH, { headers: { Authorization: "Bearer " + key(), apikey: key() }, cache: "no-store" });
  const profiles = raw.ok ? await raw.json().catch(() => ({})) : {};
  const key = ownerId ? ownerId + "::" + locationName : locationName;
  if (!profile.preset && !profile.custom) delete profiles[key];
  else profiles[key] = { preset: String(profile.preset || "").slice(0, 400), custom: String(profile.custom || "").slice(0, 600), title: String(profile.title || "").slice(0, 200), updatedAt: new Date().toISOString() };
  const response = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + PATH, {
    method: "POST",
    headers: { Authorization: "Bearer " + key(), apikey: key(), "Content-Type": "application/json", "x-upsert": "true" },
    body: JSON.stringify(profiles)
  });
  if (!response.ok) throw new Error("Não foi possível salvar o tom de voz no servidor.");
  return getVoiceProfiles(ownerId);
}
const HIDDEN_PATH = "hidden-locations.json";
export async function getHiddenLocations(ownerId) {
  try {
    const response = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + HIDDEN_PATH, {
      headers: { Authorization: "Bearer " + key(), apikey: key() }, cache: "no-store"
    });
    if (!response.ok) return {};
    const data = await response.json().catch(() => ({}));
    const all = data && typeof data === "object" ? data : {};
    if (!ownerId) return Object.fromEntries(Object.entries(all).filter(([k]) => !k.includes("::")));
    const prefix = ownerId + "::";
    return Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith(prefix)).map(([k,v]) => [k.slice(prefix.length), v]));
  } catch { return {}; }
}
export async function saveHiddenLocation(locationName, hidden, title, ownerId) {
  const response0 = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + HIDDEN_PATH, { headers: { Authorization: "Bearer " + key(), apikey: key() }, cache: "no-store" });
  const map = response0.ok ? await response0.json().catch(() => ({})) : {};
  const keyName = ownerId ? ownerId + "::" + locationName : locationName;
  if (hidden) map[keyName] = { title: String(title || "").slice(0, 200), hiddenAt: new Date().toISOString() };
  else delete map[keyName];
  const response = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + HIDDEN_PATH, {
    method: "POST",
    headers: { Authorization: "Bearer " + key(), apikey: key(), "Content-Type": "application/json", "x-upsert": "true" },
    body: JSON.stringify(map)
  });
  if (!response.ok) throw new Error("Não foi possível salvar a ficha oculta no servidor.");
  return getHiddenLocations(ownerId);
}

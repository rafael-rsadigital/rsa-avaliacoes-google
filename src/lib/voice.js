const BUCKET = "links-fotos";
const PATH = "voice-profiles.json";
function base() { return String(process.env.SUPABASE_URL || "").replace(/\/$/, ""); }
function key() { return process.env.SUPABASE_SERVICE_ROLE_KEY || ""; }
export async function getVoiceProfiles() {
  try {
    const response = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + PATH, {
      headers: { Authorization: "Bearer " + key(), apikey: key() }, cache: "no-store"
    });
    if (!response.ok) return {};
    const data = await response.json().catch(() => ({}));
    return data && typeof data === "object" ? data : {};
  } catch { return {}; }
}
export async function saveVoiceProfile(locationName, profile) {
  const profiles = await getVoiceProfiles();
  if (!profile.preset && !profile.custom) delete profiles[locationName];
  else profiles[locationName] = { preset: String(profile.preset || "").slice(0, 400), custom: String(profile.custom || "").slice(0, 600), title: String(profile.title || "").slice(0, 200), updatedAt: new Date().toISOString() };
  const response = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + PATH, {
    method: "POST",
    headers: { Authorization: "Bearer " + key(), apikey: key(), "Content-Type": "application/json", "x-upsert": "true" },
    body: JSON.stringify(profiles)
  });
  if (!response.ok) throw new Error("Não foi possível salvar o tom de voz no servidor.");
  return profiles;
}
const HIDDEN_PATH = "hidden-locations.json";
export async function getHiddenLocations() {
  try {
    const response = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + HIDDEN_PATH, {
      headers: { Authorization: "Bearer " + key(), apikey: key() }, cache: "no-store"
    });
    if (!response.ok) return {};
    const data = await response.json().catch(() => ({}));
    return data && typeof data === "object" ? data : {};
  } catch { return {}; }
}
export async function saveHiddenLocation(locationName, hidden, title) {
  const map = await getHiddenLocations();
  if (hidden) map[locationName] = { title: String(title || "").slice(0, 200), hiddenAt: new Date().toISOString() };
  else delete map[locationName];
  const response = await fetch(base() + "/storage/v1/object/" + BUCKET + "/" + HIDDEN_PATH, {
    method: "POST",
    headers: { Authorization: "Bearer " + key(), apikey: key(), "Content-Type": "application/json", "x-upsert": "true" },
    body: JSON.stringify(map)
  });
  if (!response.ok) throw new Error("Não foi possível salvar a ficha oculta no servidor.");
  return map;
}

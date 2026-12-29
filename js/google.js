"use strict";
// The Google key comes from scripts/setup_google.py and stays in this browser. It can read and change tasks and read
// calendar events, and nothing else.
const GOOGLE_KEY = "todoKey";          // its name in this browser, from when it was only for tasks
const googlePass = { token: "", until: 0, scope: "" };

function readGoogleKey() { try { return JSON.parse(localStorage.getItem(GOOGLE_KEY)); } catch (e) { return null; } }
async function importGoogleKey() {
  if (!/; wv\)/.test(navigator.userAgent)) return;      // only the frame ever receives the key
  try {
    const k = await (await fetch("http://127.0.0.1:8772/key.json")).json();
    if (!k.refresh_token) return;
    localStorage.setItem(GOOGLE_KEY, JSON.stringify(k));
    googlePass.token = "";
    await fetch("http://127.0.0.1:8772/saved");
  } catch (e) { /* normal: nothing is being sent */ }
}

async function googleToken() {
  if (googlePass.token && Date.now() < googlePass.until) return googlePass.token;
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", signal: AbortSignal.timeout(20000), body: new URLSearchParams({ grant_type: "refresh_token", ...readGoogleKey() }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error === "invalid_grant" ? "signin" : "google");
  googlePass.until = Date.now() + (j.expires_in - 60) * 1000;
  googlePass.scope = j.scope || "";
  return googlePass.token = j.access_token;
}
async function googleApi(url, options, again) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20000), ...options, headers: { Authorization: "Bearer " + await googleToken(), "Content-Type": "application/json" } });
  if (r.status === 401 && !again) { googlePass.token = ""; return googleApi(url, options, true); }
  if (!r.ok) throw new Error("google");
  return r.json();
}
async function googlePages(url) {
  let items = [], page = "";
  do {
    const j = await googleApi(url + (page && "&pageToken=" + encodeURIComponent(page)));
    items = items.concat(j.items || []);
    page = j.nextPageToken || "";
  } while (page);
  return items;
}

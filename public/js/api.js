// Thin client for the server's JSON API.
async function get(path, signal) {
  const res = await fetch(path, { signal, headers: { Accept: "application/json" } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const searchJobs = ({ q, field, offset, limit }, signal) =>
  get(`/api/jobs?${new URLSearchParams({ q, field, offset, limit })}`, signal);
export const getJob = (id) => get(`/api/jobs/${encodeURIComponent(id)}`);
export const getProfile = (id) => get(`/api/jobs/${encodeURIComponent(id)}/profile`);

/* Asking the app to do something. */
export const api = async (what, body = {}) => {
  const r = await fetch('api/do/' + what + location.search, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error(await r.text());
  return r.json();
};

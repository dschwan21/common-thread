/** Tiny client for the app's one write endpoint, used by the scripts. */
export function client(base) {
  return async function act(body) {
    const res = await fetch(`${base}/api/actions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!json.ok) throw new Error(`${body.action} failed: ${json.error}`);
    return json.result;
  };
}

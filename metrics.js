// The HTML includes verified readings for offline visits and API rate limits.
async function readCount(url, field) {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Metric request failed (${response.status})`);
  const value = (await response.json())[field];
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid count");
  return value;
}

async function refreshMetric(link) {
  const models = link.dataset.models;
  const key = "research-metric-v1:" + (models ? "downloadsAllTime:" + models : link.href);
  const count = link.querySelector("b");
  const date = link.querySelector("small");
  // Storage is optional. Requests also run on a first visit or in private mode.
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Number.isSafeInteger(saved.count) && saved.count >= 0) {
      count.textContent = saved.count.toLocaleString("en");
      if (date) {
        const day = new Date(saved.checked).toLocaleDateString("en", { dateStyle: "medium" });
        date.textContent = `(${day})`;
      }
    }
  } catch { /* Keep the HTML reading. */ }

  try {
    let value;
    if (models) {
      const downloads = await Promise.all(models.split(/\s+/).map(id =>
        readCount(`https://huggingface.co/api/models/${id}?expand=downloadsAllTime`, "downloadsAllTime")
      ));
      value = downloads.reduce((sum, n) => sum + n, 0);
    } else {
      value = await readCount(`https://api.github.com/repos${new URL(link.href).pathname}`, "stargazers_count");
    }
    count.textContent = value.toLocaleString("en");
    if (date) date.hidden = true;
    localStorage.setItem(key, JSON.stringify({ count: value, checked: Date.now() }));
  } catch { /* Keep the last complete reading when an API is unavailable. */ }
}

document.querySelectorAll("[data-stars], [data-models]").forEach(refreshMetric);

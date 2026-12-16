async function readJson(url) {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Metric request failed (${response.status})`);
  return response.json();
}

async function readCount(url, field) {
  const value = (await readJson(url))[field];
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid count");
  return value;
}

function isCompactCount(value) {
  return typeof value === "string" && /^\d+(?:\.\d+)?[kMGT]$/i.test(value);
}

async function readBadge(url, label) {
  const badge = await readJson(url);
  if (badge.label !== label) throw new Error("Unexpected badge");
  if (isCompactCount(badge.message)) return badge.message;
  if (/^\d+$/.test(badge.message) && Number.isSafeInteger(Number(badge.message))) {
    return Number(badge.message);
  }
  throw new Error("No count available");
}

async function readStars(link) {
  // GitHub assigns stars to repositories, including projects linked by subdirectory.
  const path = new URL(link.href).pathname.split("/").slice(0, 3).join("/");
  try {
    return await readCount(`https://api.github.com/repos${path}`, "stargazers_count");
  } catch {
    // Shields retrieves GitHub stars independently of the visitor's API quota.
    return readBadge(`https://img.shields.io/github/stars${path}.json`, "stars");
  }
}

async function refreshMetric(link) {
  const { models, hfDataset, pypi, stars } = link.dataset;
  const key = "research-metric-v1:" + (models ? "downloadsAllTime:" + models : link.href);
  const count = link.querySelector("b");
  // Storage is optional. Requests also run on a first visit or in private mode.
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && ((Number.isSafeInteger(saved.count) && saved.count >= 0) ||
        (!models && !hfDataset && isCompactCount(saved.count)))) {
      count.textContent = saved.count.toLocaleString("en");
    }
  } catch { /* Continue without local storage. */ }

  try {
    let value;
    if (pypi) {
      value = await readBadge(`https://img.shields.io/pepy/dt/${pypi}.json`, "downloads");
    } else if (models || hfDataset) {
      const type = models ? "models" : "datasets";
      const downloads = await Promise.all((models || hfDataset).split(/\s+/).map(id =>
        readCount(`https://huggingface.co/api/${type}/${id}?expand=downloadsAllTime`, "downloadsAllTime")
      ));
      value = downloads.reduce((sum, n) => sum + n, 0);
    } else {
      value = await readStars(link);
      link.title = "View GitHub repository";
    }
    count.textContent = value.toLocaleString("en");
    try {
      localStorage.setItem(key, JSON.stringify({ count: value }));
    } catch { /* The refreshed value is already on screen. */ }
  } catch {
    if (stars !== undefined) link.title = count.textContent === "—"
      ? "Star count unavailable. View on GitHub."
      : "Last available star count. View on GitHub.";
  }
}

document.querySelectorAll("[data-models], [data-hf-dataset], [data-pypi]").forEach(refreshMetric);

const starRefreshInterval = 5 * 60 * 1000;
let lastStarRefresh = -Infinity;
function refreshVisibleStars() {
  if (document.hidden || performance.now() - lastStarRefresh < starRefreshInterval) return;
  lastStarRefresh = performance.now();
  document.querySelectorAll("[data-stars]").forEach(refreshMetric);
}

refreshVisibleStars();
setInterval(refreshVisibleStars, starRefreshInterval);
document.addEventListener("visibilitychange", refreshVisibleStars);

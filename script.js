const resultsState = document.querySelector("#results-state");
const profileState = document.querySelector("#profile-state");
let activeYear = null;
let animeEntries = [];
let mangaEntries = [];
let currentUsername = "";
let genreRun = 0;
let detailRequestGate = Promise.resolve();
let nextDetailRequestAt = 0;
const animeDetailPromises = new Map();
const appearanceThemes = [
  { id: "rose", name: "Rose", colors: ["#f36b82", "#bd79d8"] },
  { id: "ocean", name: "Ocean", colors: ["#40d5c5", "#5da7f5"] },
  { id: "violet", name: "Violet", colors: ["#a88aff", "#ef83c5"] },
  { id: "sunset", name: "Sunset", colors: ["#ff9b63", "#f15d82"] },
  { id: "forest", name: "Forest", colors: ["#77cb91", "#dfbd68"] },
  { id: "cobalt", name: "Cobalt", colors: ["#609bf6", "#69d9e4"] },
  { id: "gold", name: "Golden Hour", colors: ["#efc66c", "#fa936a"] },
  { id: "berry", name: "Berry", colors: ["#df70ae", "#a47df2"] },
  { id: "mint", name: "Mint", colors: ["#50d0b0", "#9bc779"] },
  { id: "coral", name: "Coral", colors: ["#ff806f", "#efbb70"] },
  { id: "ice", name: "Glacier", colors: ["#80c8ed", "#aaa0fa"] },
  { id: "mono", name: "Monochrome", colors: ["#d2d2dc", "#858b9c"] },
];

if (resultsState) loadWrappedProfile();
if (profileState) loadProfileHome();
if (document.querySelector("#activity-state")) loadActivityPage();
if (document.querySelector("#recommendation-state")) loadRecommendations();
setupUsernameMemory();
setupAppearanceSettings();
if (document.querySelector(".poster-backdrop")) {
  drawCachedPosterBackdrop();
  setupMotionToggle();
}

function setupUsernameMemory() {
  const storageKey = "mal-analyzer-last-username";
  const input = document.querySelector("#username");
  if (input) {
    try { input.value = localStorage.getItem(storageKey) || ""; }
    catch { /* The form still works if browser storage is disabled. */ }
    input.form?.addEventListener("submit", () => {
      const username = input.value.trim();
      if (!username) return;
      input.value = username;
      try { localStorage.setItem(storageKey, username); }
      catch { /* Remembering is optional if browser storage is disabled. */ }
    });
  }

  const searchedUsername = (new URLSearchParams(window.location.search).get("username") || "").trim();
  if (searchedUsername) {
    try { localStorage.setItem(storageKey, searchedUsername); }
    catch { /* The recap still works if browser storage is disabled. */ }
  }
}

function setupAppearanceSettings() {
  const dialog = document.querySelector("#appearance-settings");
  if (!dialog) return;
  const storedTheme = readPreference("mal-analyzer-theme", "rose");
  const storedMode = readPreference("mal-analyzer-mode", "dark");
  applyAppearance(storedTheme, storedMode);

  const themeOptions = document.querySelector("#theme-options");
  for (const theme of appearanceThemes) {
    const button = document.createElement("button");
    button.className = "theme-choice";
    button.type = "button";
    button.dataset.themeOption = theme.id;
    button.setAttribute("aria-pressed", String(theme.id === storedTheme));
    button.setAttribute("aria-label", `${theme.name} color theme`);
    const swatches = document.createElement("span");
    swatches.className = "theme-swatches";
    for (const color of theme.colors) {
      const swatch = document.createElement("span");
      swatch.style.backgroundColor = color;
      swatches.append(swatch);
    }
    const name = document.createElement("span");
    name.className = "theme-name";
    name.textContent = theme.name;
    button.append(swatches, name);
    button.addEventListener("click", () => {
      applyAppearance(theme.id, document.documentElement.dataset.mode || "dark");
      savePreference("mal-analyzer-theme", theme.id);
      for (const choice of themeOptions.querySelectorAll(".theme-choice")) {
        choice.setAttribute("aria-pressed", String(choice.dataset.themeOption === theme.id));
      }
    });
    themeOptions.append(button);
  }

  const modeOptions = document.querySelector("#mode-options");
  for (const button of modeOptions.querySelectorAll("[data-mode-option]")) {
    button.setAttribute("aria-pressed", String(button.dataset.modeOption === storedMode));
    button.addEventListener("click", () => {
      const mode = button.dataset.modeOption;
      applyAppearance(document.documentElement.dataset.theme || "rose", mode);
      savePreference("mal-analyzer-mode", mode);
      for (const option of modeOptions.querySelectorAll("[data-mode-option]")) {
        option.setAttribute("aria-pressed", String(option.dataset.modeOption === mode));
      }
    });
  }

  for (const button of document.querySelectorAll(".settings-button")) {
    button.addEventListener("click", () => dialog.showModal());
  }
  dialog.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

function applyAppearance(theme, mode) {
  const validTheme = appearanceThemes.some((option) => option.id === theme) ? theme : "rose";
  const validMode = mode === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = validTheme;
  document.documentElement.dataset.mode = validMode;
}

function readPreference(key, fallback) {
  try { return localStorage.getItem(key) || fallback; }
  catch { return fallback; }
}

function savePreference(key, value) {
  try { localStorage.setItem(key, value); }
  catch { /* The setting still applies for this page. */ }
}

async function loadWrappedProfile() {
  currentUsername = (new URLSearchParams(window.location.search).get("username") || "").trim();
  if (!currentUsername) {
    showError("Enter a MyAnimeList username to create a recap.");
    return;
  }

  const profileLink = document.createElement("a");
  profileLink.href = `https://myanimelist.net/profile/${encodeURIComponent(currentUsername)}`;
  profileLink.target = "_blank";
  profileLink.rel = "noopener noreferrer";
  profileLink.textContent = `@${currentUsername} on MyAnimeList ↗`;
  document.querySelector("#profile-link-wrap").append(profileLink);

  const [animeResult, mangaResult] = await Promise.allSettled([
    fetchMediaList(currentUsername, "anime"),
    fetchMediaList(currentUsername, "manga"),
  ]);

  if (animeResult.status === "rejected") {
    showError(getErrorMessage(animeResult.reason));
    return;
  }
  animeEntries = animeResult.value.map((entry) => normalizeEntry(entry, "anime")).filter(Boolean);
  loadUserPosterBackdrop(animeEntries);
  if (mangaResult.status === "fulfilled") {
    mangaEntries = mangaResult.value.map((entry) => normalizeEntry(entry, "manga")).filter(Boolean);
  } else {
    document.querySelector("#manga-results").hidden = true;
    document.querySelector("#manga-error").hidden = false;
    document.querySelector("#manga-error").textContent = `Manga stats couldn’t be loaded: ${getErrorMessage(mangaResult.reason)}`;
  }

  const earliestYear = [...animeEntries, ...mangaEntries]
    .map((entry) => yearFromDate(entry.finishedAt || entry.updatedAt))
    .filter((year) => Number.isInteger(year) && year >= 1900)
    .reduce((min, year) => Math.min(min, year), new Date().getFullYear());
  const latestYear = new Date().getFullYear();
  const requestedYear = Number(new URLSearchParams(window.location.search).get("year"));
  activeYear = Number.isInteger(requestedYear) && requestedYear >= earliestYear && requestedYear <= latestYear
    ? requestedYear
    : latestYear;

  buildYearNavigation(earliestYear, latestYear);
  document.querySelector("#results-state").hidden = true;
  document.querySelector("#wrapped-dashboard").hidden = false;
  renderSelectedYear();
}

async function loadProfileHome() {
  currentUsername = (new URLSearchParams(window.location.search).get("username") || "").trim();
  if (!currentUsername) {
    showProfileError("Enter a MyAnimeList username to see your profile home.");
    return;
  }

  document.querySelector("#profile-greeting").textContent = `${currentUsername}.`;
  document.querySelector("#profile-intro").textContent = `Here’s what you’ve been watching and reading lately, @${currentUsername}.`;
  const wrappedLink = new URL("./results.html", window.location.href);
  wrappedLink.searchParams.set("username", currentUsername);
  document.querySelector("#wrapped-banner").href = wrappedLink.href;
  for (const [id, page] of [["#anime-recommend-link", "recommendations-anime.html"], ["#manga-recommend-link", "recommendations-manga.html"]]) {
    const link = document.querySelector(id);
    link.href = `./${page}?username=${encodeURIComponent(currentUsername)}`;
  }

  const [animeResult, mangaResult] = await Promise.allSettled([
    fetchMediaList(currentUsername, "anime"),
    fetchMediaList(currentUsername, "manga"),
  ]);
  if (animeResult.status === "rejected") {
    showProfileError(getErrorMessage(animeResult.reason));
    return;
  }

  animeEntries = animeResult.value.map((entry) => normalizeEntry(entry, "anime")).filter(Boolean);
  loadUserPosterBackdrop(animeEntries);
  renderRecentList(animeEntries, "#recent-anime-list", "anime");
  if (mangaResult.status === "fulfilled") {
    mangaEntries = mangaResult.value.map((entry) => normalizeEntry(entry, "manga")).filter(Boolean);
    renderRecentList(mangaEntries, "#recent-manga-list", "manga");
  } else {
    document.querySelector("#recent-manga-list").hidden = true;
    const error = document.querySelector("#profile-manga-error");
    error.hidden = false;
    error.textContent = `Manga activity couldn’t be loaded: ${getErrorMessage(mangaResult.reason)}`;
  }
  document.querySelector("#profile-state").hidden = true;
  document.querySelector("#profile-dashboard").hidden = false;
  setupActivityLinks();
}

function setupActivityLinks() {
  for (const panel of document.querySelectorAll("[data-activity-link]")) {
    const kind = panel.dataset.activityLink;
    const target = new URL("./activity.html", window.location.href);
    target.searchParams.set("username", currentUsername);
    target.searchParams.set("kind", kind);
    panel.tabIndex = 0;
    panel.setAttribute("role", "link");
    panel.setAttribute("aria-label", `View all ${kind} list entries`);
    panel.addEventListener("click", (event) => {
      if (event.target.closest("a, button")) return;
      window.location.href = target.href;
    });
    panel.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        window.location.href = target.href;
      }
    });
  }
}

async function loadActivityPage() {
  currentUsername = (new URLSearchParams(window.location.search).get("username") || "").trim();
  const kind = new URLSearchParams(window.location.search).get("kind") === "manga" ? "manga" : "anime";
  if (!currentUsername) {
    const state = document.querySelector("#activity-state");
    state.replaceChildren();
    const message = document.createElement("p");
    message.textContent = "Open activity from a profile so we can load its public MAL lists.";
    const link = document.createElement("a");
    link.href = "./";
    link.textContent = "Choose a profile";
    state.append(message, link);
    return;
  }
  document.querySelector("#activity-username").textContent = `@${currentUsername}`;
  const title = kind === "manga" ? "Your manga list" : "Your anime list";
  document.querySelector("#activity-title").textContent = title;
  document.querySelector("#activity-list-title").textContent = title;
  document.querySelector("#activity-intro-kind").textContent = kind;
  document.title = `${title} — MAL Analyzer`;
  const back = document.querySelector("#activity-back");
  back.href = `./profile.html?username=${encodeURIComponent(currentUsername)}`;
  try {
    const rawEntries = await fetchMediaList(currentUsername, kind);
    const completed = rawEntries.map((entry) => normalizeEntry(entry, kind)).filter((entry) => entry && isCompletedEntry(entry));
    renderActivityRows(completed, kind);
    document.querySelector("#activity-state").hidden = true;
    document.querySelector("#activity-dashboard").hidden = false;
  } catch (error) {
    const state = document.querySelector("#activity-state");
    state.textContent = getErrorMessage(error);
  }
}

function renderActivityRows(entries, kind) {
  const list = document.querySelector("#activity-list");
  document.querySelector("#activity-entry-count").textContent = `${entries.length} ${entries.length === 1 ? "entry" : "entries"}`;
  list.replaceChildren();
  const sorted = [...entries].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }));
  if (!sorted.length) {
    const empty = document.createElement("li");
    empty.className = "activity-empty";
    empty.textContent = `No ${kind} entries were found on this public list.`;
    list.append(empty);
    return;
  }
  for (const entry of sorted) {
    const row = document.createElement("li");
    row.className = "activity-row";
    const button = document.createElement("button");
    button.className = "activity-banner";
    button.type = "button";
    button.setAttribute("aria-label", entry.id ? `Open ${entry.title} on MyAnimeList` : entry.title);
    if (entry.id) {
      button.addEventListener("click", () => {
        window.open(`https://myanimelist.net/${kind}/${encodeURIComponent(entry.id)}`, "_blank", "noopener,noreferrer");
      });
    } else {
      button.disabled = true;
    }
    const cover = document.createElement("img");
    cover.className = "activity-row-cover";
    cover.alt = "";
    cover.loading = "lazy";
    cover.decoding = "async";
    if (entry.image) cover.src = entry.image;
    else cover.hidden = true;
    cover.addEventListener("error", () => { cover.hidden = true; });
    const body = document.createElement("div");
    body.className = "activity-row-copy";
    const title = document.createElement("h2");
    title.textContent = entry.title;
    const meta = document.createElement("p");
    const status = entry.status ? entry.status.replaceAll("_", " ") : "List entry";
    const unit = kind === "anime" ? "episodes" : "chapters";
    meta.textContent = [status, entry.progress ? `${entry.progress} ${unit}` : "", entry.score ? `Score ${entry.score}` : ""].filter(Boolean).join(" · ");
    const updated = document.createElement("p");
    updated.className = "activity-row-date";
    updated.textContent = entry.updatedAt ? `Updated ${formatDate(entry.updatedAt)}` : entry.finishedAt ? `Completed ${formatDate(entry.finishedAt)}` : "Date not listed";
    body.append(title, meta, updated);
    button.append(cover, body);
    row.append(button);
    list.append(row);
  }
}

async function loadRecommendations() {
  const params = new URLSearchParams(window.location.search);
  currentUsername = (params.get("username") || "").trim();
  const kind = document.body.dataset.recommendationKind || "anime";
  document.querySelector("#recommendation-title").textContent = kind === "manga"
    ? "Ten manga & light novel picks for you."
    : "Ten anime picks for you.";
  document.querySelector("#recommendation-intro").textContent = `Built from @${currentUsername || "your MAL profile"}’s list, recent activity, ratings, genres, and watch or read plans.`;
  const back = document.querySelector("#recommendation-back");
  back.href = `./profile.html?username=${encodeURIComponent(currentUsername)}`;
  if (!currentUsername) return showRecommendationError("Open recommendations from a profile so we can read its public MAL list.");
  try {
    const otherKind = kind === "anime" ? "manga" : "anime";
    const [listResult, otherListResult] = await Promise.allSettled([
      fetchMediaList(currentUsername, kind),
      fetchMediaList(currentUsername, otherKind),
    ]);
    if (listResult.status === "rejected") throw listResult.reason;
    const entries = listResult.value.map((entry) => normalizeEntry(entry, kind)).filter(Boolean);
    const otherEntries = otherListResult.status === "fulfilled"
      ? otherListResult.value.map((entry) => normalizeEntry(entry, otherKind)).filter(Boolean)
      : [];
    const favoritesPromise = fetch(`https://jikan.lucashdo.com/v1/users/${encodeURIComponent(currentUsername)}/favorites`).then(async (response) => {
      if (!response.ok) return [];
      const result = await response.json();
      return result.data || result;
    }).catch(() => []);
    const favorites = await favoritesPromise;
    const favoriteRows = Array.isArray(favorites?.[kind]) ? favorites[kind] : [];
    const favoriteEntries = favoriteRows.map((item) => ({
      id: item.mal_id || item.malId || item.id,
      title: item.title || item.name || "MAL favorite",
      image: item.images?.jpg?.image_url || item.image_url || "",
      score: 0,
      status: "favorite",
      updatedAt: "",
      finishedAt: "",
    })).filter((entry) => entry.id);
    const watched = new Set(entries.filter((entry) => entry.status !== (kind === "anime" ? "plan_to_watch" : "plan_to_read")).map((entry) => String(entry.id)));
    const blocked = new Set(entries.filter((entry) => ["dropped", "plan_to_watch", "plan_to_read"].includes(entry.status)).map((entry) => String(entry.id)));
    const planSeeds = entries.filter((entry) => entry.status === (kind === "anime" ? "plan_to_watch" : "plan_to_read")).slice(0, 4);
    const ratedRecentSeeds = [...entries].filter((entry) => entry.id && (entry.score > 0 || isRecentEntry(entry))).sort((a, b) => {
      const aRecent = isRecentEntry(a) ? 1 : 0;
      const bRecent = isRecentEntry(b) ? 1 : 0;
      return bRecent - aRecent || b.score - a.score || dateValue(b.updatedAt || b.finishedAt) - dateValue(a.updatedAt || a.finishedAt);
    }).slice(0, 12);
    const seedEntries = [...new Map([...ratedRecentSeeds, ...planSeeds, ...favoriteEntries].filter((entry) => entry.id).map((entry) => [String(entry.id), entry])).values()].slice(0, 18);
    if (!seedEntries.length) throw new Error("There are not enough rated or recently updated titles on this list yet.");

    const seedDetails = await mapWithLimit(seedEntries, 4, (entry) => getMediaDetails(entry.id, kind).catch(() => null));
    const genreCounts = new Map();
    const genreWeights = new Map();
    seedDetails.forEach((detail, index) => {
      const entry = seedEntries[index];
      for (const genre of detail?.genres || []) {
        genreCounts.set(genre, (genreCounts.get(genre) || 0) + 1);
        genreWeights.set(genre, (genreWeights.get(genre) || 0) + (isRecentEntry(entry) ? 2 : 1) * (entry.score ? entry.score / 8 : 0.8));
      }
    });
    const popularGenres = [...genreWeights.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name]) => name);
    const studioWeights = new Map();
    const creatorWeights = new Map();
    seedDetails.forEach((detail, index) => {
      const weight = (isRecentEntry(seedEntries[index]) ? 2 : 1) * (seedEntries[index].score ? seedEntries[index].score / 8 : 0.8);
      for (const studio of [...(detail?.studios || []), ...(detail?.producers || []), ...(detail?.serializations || [])]) studioWeights.set(studio, (studioWeights.get(studio) || 0) + weight);
      for (const creator of [...(detail?.authors || []), ...(detail?.staff || [])]) creatorWeights.set(creator, (creatorWeights.get(creator) || 0) + weight);
    });
    const seedMemberLogs = seedDetails.map((detail) => Number(detail?.members || 0)).filter((members) => members > 0).map((members) => Math.log1p(members));
    const averageMemberLog = seedMemberLogs.length ? seedMemberLogs.reduce((sum, value) => sum + value, 0) / seedMemberLogs.length : 0;
    const lengthBySeries = new Map();
    seedDetails.forEach((detail, index) => {
      const length = Number(kind === "anime" ? detail?.episodes : detail?.chapters);
      if (!length) return;
      const key = kind === "anime" ? seriesKey(seedEntries[index].title) : String(seedEntries[index].id);
      lengthBySeries.set(key, (lengthBySeries.get(key) || 0) + length);
    });
    const seriesLengths = [...lengthBySeries.values()];
    const averageLength = seriesLengths.length ? seriesLengths.reduce((sum, value) => sum + value, 0) / seriesLengths.length : 0;
    const candidateMap = new Map();
    const recPaths = await Promise.all(seedEntries.map(async (entry, index) => {
      const routeKind = kind === "anime" ? "anime" : "manga";
      const response = await fetch(`https://jikan.lucashdo.com/v1/${routeKind}/${encodeURIComponent(entry.id)}/recommendations`).catch(() => null);
      if (!response?.ok) return [];
      const result = await response.json().catch(() => ({}));
      return (result.data || []).map((row) => ({ item: row.entry || row, seed: entry, seedDetail: seedDetails[index], votes: Number(row.votes || 0) }));
    }));
    for (const row of recPaths.flat()) {
      const item = row.item;
      const id = item?.mal_id || item?.malId || item?.id;
      if (!id || watched.has(String(id)) || blocked.has(String(id))) continue;
      const current = candidateMap.get(String(id)) || { id, title: item.title || item.name || "Untitled", image: getMediaImage(item), mediaType: item.type || item.media_type || "", votes: 0, sources: [], recentSources: 0, favoriteSignal: favoriteEntries.some((favorite) => String(favorite.id) === String(id)), scoreSignal: 0 };
      current.votes += row.votes;
      current.sources.push(row.seed.title);
      if (isRecentEntry(row.seed)) current.recentSources += 1;
      current.scoreSignal += row.seed.score || 0;
      candidateMap.set(String(id), current);
    }
    let candidates = [...candidateMap.values()];
    if (candidates.length < 25) {
      const popularPages = await Promise.all([1, 2].map(async (page) => {
        const response = await fetch(`https://jikan.lucashdo.com/v1/top/${kind}?limit=25&page=${page}`).catch(() => null);
        if (!response?.ok) return [];
        const result = await response.json().catch(() => ({}));
        return result.data || [];
      }));
      for (const item of popularPages.flat()) {
        const id = item.mal_id || item.malId || item.id;
        if (!id || watched.has(String(id)) || candidateMap.has(String(id))) continue;
        candidateMap.set(String(id), { id, title: item.title || item.name || "Untitled", image: getMediaImage(item), mediaType: item.type || item.media_type || "", votes: 0, sources: [], recentSources: 0, favoriteSignal: false, scoreSignal: 0 });
      }
      candidates = [...candidateMap.values()];
    }
    candidates = candidates.sort((a, b) => b.votes - a.votes || b.sources.length - a.sources.length).slice(0, 40);
    const detailed = await mapWithLimit(candidates, 4, async (candidate) => ({ ...candidate, detail: await getMediaDetails(candidate.id, kind).catch(() => null) }));
    const scored = detailed.map((candidate) => {
      const detail = candidate.detail || {};
      const genres = detail.genres || [];
      const overlap = genres.reduce((sum, genre) => sum + (genreWeights.get(genre) || 0), 0);
      const studioOverlap = (detail.studios || []).reduce((sum, studio) => sum + (studioWeights.get(studio) || 0), 0);
      const productionOverlap = [...(detail.producers || []), ...(detail.serializations || [])].reduce((sum, person) => sum + (studioWeights.get(person) || 0), 0);
      const creatorOverlap = [...(detail.authors || []), ...(detail.staff || [])].reduce((sum, person) => sum + (creatorWeights.get(person) || 0), 0);
      const rating = Number(detail.score || 0);
      const members = Number(detail.members || 0);
      const popularityFit = averageMemberLog && members ? Math.max(0, 1 - Math.abs(Math.log1p(members) - averageMemberLog) / 8) : 0;
      const ratingFit = rating >= 7 ? (rating - 7) * 1.15 : rating > 0 ? -(7 - rating) * 1.8 : -4;
      const length = Number(kind === "anime" ? detail.episodes : detail.chapters) || 0;
      const lengthFit = !averageLength || !length ? 0 : Math.max(0, 1 - Math.abs(Math.log((length + 1) / (averageLength + 1))) / 2.2);
      const droppedGenres = new Set(seedDetails.filter((_, index) => seedEntries[index]?.status === "dropped").flatMap((seed) => seed?.genres || []));
      const droppedPenalty = genres.some((genre) => droppedGenres.has(genre)) ? -1.5 : 0;
      const score = overlap * 2.2 + Math.min(2, (studioOverlap + productionOverlap) * .4) + Math.min(2.5, creatorOverlap * .55) + popularityFit * 1.2 + candidate.recentSources * 2.1 + Math.min(3, candidate.sources.length * .65) + ratingFit + lengthFit * 1.1 + (candidate.favoriteSignal ? 2 : 0) + droppedPenalty;
      return { ...candidate, rating, score, length, genres, synopsis: detail.synopsis || "", mediaType: detail.mediaType || candidate.mediaType || "", studios: detail.studios || [], authors: detail.authors || [], staff: detail.staff || [], members, source: candidate.sources[0] || "Your MAL interests" };
    }).filter((candidate) => candidate.title);
    const listedIds = new Set([...entries, ...otherEntries].map((entry) => String(entry.id)));
    const listedSeriesKeys = new Set([...entries, ...otherEntries]
      .map((entry) => seriesKey(entry.title))
      .filter((titleKey) => titleKey.length > 3));
    const withRelations = await mapWithLimit(scored, 4, async (candidate) => ({
      ...candidate,
      relations: await getMediaRelations(candidate.id, kind).catch(() => []),
    }));
    const relationSafe = withRelations.filter((candidate) => {
      const related = candidate.relations.flatMap((group) => (group.entries || group.entry || []).map((entry) => ({
        id: String(entry.mal_id || entry.malId || entry.id || ""),
        relation: String(group.relation || "").toLowerCase(),
      })));
      const linkedToListedTitle = related.some((entry) => entry.id && listedIds.has(entry.id));
      const sameNormalizedTitle = listedSeriesKeys.has(seriesKey(candidate.title));
      const overlapsListedSeries = linkedToListedTitle || sameNormalizedTitle;
      return !overlapsListedSeries;
    });
    const firstSeasonCandidates = await mapWithLimit(relationSafe, 4, (candidate) => resolveFirstSeason(candidate, kind, listedIds, listedSeriesKeys));
    const firstSeasonMap = new Map();
    for (const candidate of firstSeasonCandidates.filter(Boolean)) {
      if (isLaterSeasonTitle(candidate.title)) continue;
      const key = String(candidate.id);
      const previous = firstSeasonMap.get(key);
      if (!previous || candidate.score > previous.score) firstSeasonMap.set(key, candidate);
    }
    const orderedCandidates = [...firstSeasonMap.values()];
    const reviewCandidates = orderedCandidates.slice().sort((a, b) => b.score - a.score).slice(0, 12);
    await Promise.all(reviewCandidates.map(async (item) => {
      const response = await fetch(`https://jikan.lucashdo.com/v1/${kind}/${encodeURIComponent(item.id)}/reviews`).catch(() => null);
      if (!response?.ok) return;
      const result = await response.json().catch(() => ({}));
      const reviews = (result.data || []).slice(0, 5);
      const positiveWords = /masterpiece|excellent|beautiful|great|recommend|favorite|enjoyed|amazing|strong|love/gi;
      const negativeWords = /boring|slow|disappoint|weak|confusing|poor|rushed|waste|bad/gi;
      item.reviewText = reviews.map((review) => review.review || "").filter(Boolean).join(" ").slice(0, 500);
      item.reviewSignal = (item.reviewText.match(positiveWords) || []).length - (item.reviewText.match(negativeWords) || []).length;
      item.score += Math.max(-2, Math.min(2, item.reviewSignal * .25));
    }));
    const highRated = orderedCandidates.filter((item) => item.rating >= 8).sort((a, b) => b.score - a.score || b.rating - a.rating);
    const niche = orderedCandidates.filter((item) => item.rating >= 7 && item.rating < 8).sort((a, b) => b.score - a.score);
    const chosen = [...highRated.slice(0, 6), ...niche.slice(0, 4)];
    while (chosen.length < 10) {
      const next = orderedCandidates.filter((item) => !chosen.some((pick) => String(pick.id) === String(item.id))).sort((a, b) => b.score - a.score)[0];
      if (!next) break;
      chosen.push(next);
    }
    if (chosen.length < 10) throw new Error(`MAL returned only ${chosen.length} eligible titles after filtering watched series and cross-media adaptations. Try again later or check that both public lists have more entries.`);
    renderRecommendations(chosen.slice(0, 10), kind);
    const topGenre = popularGenres[0];
    document.querySelector("#recommendation-note").textContent = `Ranked using ${entries.length} list entries, ${topGenre ? `${topGenre} as your most common genre` : "available title details"}, ratings, recency, typical ${kind === "anime" ? "episode" : "chapter"} length, creator and production overlap, and MAL member counts. Already watched, planned, and dropped titles are filtered out. MAL public favorites are used when available.`;
    document.querySelector("#recommendation-state").hidden = true;
    document.querySelector("#recommendation-results").hidden = false;
  } catch (error) { showRecommendationError(getErrorMessage(error)); }
}

function isRecentEntry(entry) {
  const date = parseDate(entry.updatedAt || entry.finishedAt);
  return Boolean(date && date >= new Date(new Date().setMonth(new Date().getMonth() - 12)));
}

async function mapWithLimit(items, limit, callback) {
  const results = new Array(items.length);
  let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await callback(items[index], index);
    }
  }));
  return results;
}

function seriesKey(title) {
  return String(title || "").toLowerCase()
    .replace(/\b(light novel|web novel|novel|manga|anime|manhwa|manhua|comic)\b/g, " ")
    .replace(/\b(season|series|part|cour)\s*(one|two|three|four|\d+|ii|iii|iv|v)?\b/g, " ")
    .replace(/\b(2nd|3rd|4th|second|third|fourth)\b/g, " ")
    .replace(/\b(ii|iii|iv|v|2|3|4|5)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

function isLaterSeasonTitle(title) {
  const value = String(title || "").toLowerCase();
  const laterNumber = "(?:2|3|4|5|6|7|8|9|\\d{2,})";
  const laterWord = "(?:ii|iii|iv|v|vi|vii|viii|ix|x|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)";
  return new RegExp(`\\b(?:season|series|part|cour)\\s*(?:${laterNumber}|${laterWord})\\b`, "i").test(value) ||
    new RegExp(`\\b(?:${laterNumber}(?:st|nd|rd|th)|${laterWord})\\s+season\\b`, "i").test(value) ||
    new RegExp(`\\bs\\s*${laterNumber}\\b`, "i").test(value) ||
    new RegExp(`\\s+${laterNumber}\\s*$`, "i").test(value) ||
    new RegExp(`\\s+${laterWord}\\s*$`, "i").test(value);
}

function getMediaImage(data) {
  return data?.images?.webp?.large_image_url || data?.images?.webp?.image_url ||
    data?.images?.jpg?.large_image_url || data?.images?.jpg?.image_url ||
    data?.main_picture?.large || data?.main_picture?.medium || data?.image_url || data?.imageUrl || "";
}

async function getMediaDetails(id, kind) {
  const url = `https://jikan.lucashdo.com/v1/${kind}/${encodeURIComponent(id)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`MAL detail request failed (${response.status})`);
  const result = await response.json();
  const data = result.data || result;
  let staff = [];
  if (kind === "anime") {
    const staffResponse = await fetch(`https://jikan.lucashdo.com/v1/anime/${encodeURIComponent(id)}/staff`).catch(() => null);
    if (staffResponse?.ok) {
      const staffResult = await staffResponse.json().catch(() => ({}));
      staff = (staffResult.data || []).map((row) => row.person?.name || row.name || "").filter(Boolean);
    }
  }
  return {
    mediaType: data.type || data.media_type || "",
    genres: (data.genres || []).map((genre) => typeof genre === "string" ? genre : genre?.name).filter(Boolean),
    score: Number(data.score || 0),
    episodes: Number(data.episodes || data.num_episodes || 0),
    chapters: Number(data.chapters || data.num_chapters || 0),
    synopsis: data.synopsis || data.background || "",
    studios: (data.studios || []).map((studio) => studio?.name || studio).filter(Boolean),
    producers: (data.producers || []).map((producer) => producer?.name || producer).filter(Boolean),
    authors: (data.authors || []).map((author) => author?.name || author).filter(Boolean),
    serializations: (data.serializations || []).map((serialization) => serialization?.name || serialization).filter(Boolean),
    staff,
    members: Number(data.members || data.member_count || 0),
    status: data.status || data.airing_status || "Status unavailable",
    image: getMediaImage(data),
  };
}

async function getMediaRelations(id, kind) {
  const response = await fetch(`https://jikan.lucashdo.com/v1/${kind}/${encodeURIComponent(id)}/relations`);
  if (!response.ok) throw new Error(`MAL relation request failed (${response.status})`);
  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

async function resolveFirstSeason(candidate, kind, listedIds, listedSeriesKeys) {
  let currentId = String(candidate.id);
  let currentTitle = candidate.title;
  let currentImage = candidate.image;
  let currentRelations = candidate.relations || [];
  const seen = new Set([currentId]);
  let movedToPrequel = false;

  for (let depth = 0; depth < 6; depth += 1) {
    const prequels = currentRelations
      .filter((group) => String(group.relation || "").toLowerCase().includes("prequel"))
      .flatMap((group) => group.entries || group.entry || [])
      .filter((entry) => normalizeMediaType(entry.type) === kind)
      .sort((a, b) => Number(a.mal_id || a.id || 0) - Number(b.mal_id || b.id || 0));
    const previous = prequels.find((entry) => {
      const id = String(entry.mal_id || entry.malId || entry.id || "");
      return id && !seen.has(id);
    });
    if (!previous) break;

    const previousId = String(previous.mal_id || previous.malId || previous.id);
    const previousTitle = previous.name || previous.title || currentTitle;
    if (listedIds.has(previousId) || listedSeriesKeys.has(seriesKey(previousTitle))) return null;
    seen.add(previousId);
    currentId = previousId;
    currentTitle = previousTitle;
    currentImage = getMediaImage(previous) || currentImage;
    movedToPrequel = true;
    currentRelations = await getMediaRelations(currentId, kind).catch(() => []);
  }

  if (!movedToPrequel) {
    return isLaterSeasonTitle(candidate.title)
      ? findFirstSeasonByTitle(candidate, kind, listedIds, listedSeriesKeys)
      : candidate;
  }
  const detail = await getMediaDetails(currentId, kind).catch(() => null);
  if (!detail) return null;
  return {
    ...candidate,
    id: currentId,
    title: currentTitle,
    image: detail.image || currentImage,
    detail,
    mediaType: detail.mediaType || candidate.mediaType || "",
    rating: Number(detail.score || 0),
    length: Number(kind === "anime" ? detail.episodes : detail.chapters) || 0,
    members: Number(detail.members || 0),
    genres: detail.genres || [],
    synopsis: detail.synopsis || "",
  };
}

async function findFirstSeasonByTitle(candidate, kind, listedIds, listedSeriesKeys) {
  const baseTitle = String(candidate.title || "")
    .replace(/\s+(?:(?:2|3|4|5|6|7|8|9|\d{2,})(?:st|nd|rd|th)?|ii|iii|iv|v|vi|vii|viii|ix|x)\s*$/i, "")
    .replace(/\s+(?:season|series|part|cour)\s*(?:2|3|4|5|6|7|8|9|\d{2,}|ii|iii|iv|v|vi|vii|viii|ix|x|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s*$/i, "")
    .replace(/\s+(?:2nd|3rd|4th|5th|second|third|fourth|fifth)\s+season\s*$/i, "")
    .trim();
  if (!baseTitle || baseTitle === candidate.title) return null;

  const url = new URL(`https://jikan.lucashdo.com/v1/${kind}`);
  url.searchParams.set("q", baseTitle);
  url.searchParams.set("limit", "25");
  const response = await fetch(url).catch(() => null);
  if (!response?.ok) return null;
  const result = await response.json().catch(() => ({}));
  const matches = (result.data || []).filter((entry) => {
    const id = String(entry.mal_id || entry.malId || entry.id || "");
    const title = entry.title || entry.name || "";
    const titleKey = seriesKey(title);
    return id && id !== String(candidate.id) && !listedIds.has(id) &&
      !isLaterSeasonTitle(title) && titleKey === seriesKey(baseTitle) &&
      !listedSeriesKeys.has(titleKey);
  });
  if (!matches.length) return null;
  matches.sort((a, b) => {
    const aDate = dateValue(a.aired?.from || a.published?.from);
    const bDate = dateValue(b.aired?.from || b.published?.from);
    return aDate - bDate || Number(a.mal_id || a.id) - Number(b.mal_id || b.id);
  });
  const first = matches[0];
  const id = String(first.mal_id || first.malId || first.id);
  const detail = await getMediaDetails(id, kind).catch(() => null);
  if (!detail) return null;
  return {
    ...candidate,
    id,
    title: first.title || first.name || baseTitle,
    image: detail.image || getMediaImage(first),
    detail,
    mediaType: detail.mediaType || first.type || candidate.mediaType || "",
    rating: Number(detail.score || 0),
    length: Number(kind === "anime" ? detail.episodes : detail.chapters) || 0,
    members: Number(detail.members || 0),
    genres: detail.genres || [],
    synopsis: detail.synopsis || "",
  };
}

function normalizeMediaType(value) {
  return String(value || "").trim().toLowerCase().replace(/[\-_]+/g, " ").replace(/\s+/g, " ");
}

function renderRecommendations(items, kind) {
  const grid = document.querySelector("#recommendation-list");
  grid.replaceChildren();
  items.forEach((item, index) => {
    const card = document.createElement("a");
    card.className = "recommendation-result-card";
    card.href = `https://myanimelist.net/${kind}/${encodeURIComponent(item.id)}`;
    card.target = "_blank";
    card.rel = "noopener noreferrer";
    card.setAttribute("aria-label", `Open ${item.title} on MyAnimeList`);
    card.style.setProperty("--reveal-delay", `${index * 110}ms`);
    const coverFrame = document.createElement("div");
    coverFrame.className = "recommendation-cover-frame";
    const cover = document.createElement("img");
    cover.className = "recommendation-cover";
    cover.alt = `${item.title} cover`;
    cover.loading = "lazy";
    const coverUrl = item.detail?.image || item.image || "";
    cover.hidden = !coverUrl;
    cover.src = coverUrl;
    cover.addEventListener("error", () => {
      cover.hidden = true;
      coverFrame.classList.add("cover-missing");
      placeholder.hidden = false;
    });
    const placeholder = document.createElement("span");
    placeholder.className = "cover-placeholder";
    placeholder.textContent = kind === "anime" ? "✦" : "▤";
    placeholder.hidden = Boolean(coverUrl);
    coverFrame.append(cover, placeholder);
    const body = document.createElement("div");
    body.className = "recommendation-result-copy";
    const rank = document.createElement("span");
    rank.className = "recommendation-rank";
    rank.textContent = `PICK ${String(index + 1).padStart(2, "0")}`;
    const title = document.createElement("h2");
    title.textContent = item.title;
    const meta = document.createElement("p");
    meta.className = "recommendation-meta";
    const length = item.length ? `${item.length} ${kind === "anime" ? "episodes" : "chapters"}` : "Length not listed";
    const airingStatus = normalizeAiringStatus(item.detail?.status);
    const mediaTypeLabel = item.mediaType ? ` · ${item.mediaType}` : "";
    meta.textContent = `${item.rating ? `MAL ${item.rating.toFixed(1)}` : "MAL score unavailable"} · ${airingStatus} · ${length}${mediaTypeLabel}${item.members ? ` · ${item.members.toLocaleString()} members` : ""}${item.genres.length ? ` · ${item.genres.slice(0, 3).join(" / ")}` : ""}`;
    const synopsis = document.createElement("p");
    synopsis.className = "recommendation-synopsis";
    synopsis.textContent = item.synopsis ? `${item.synopsis.slice(0, 260).trim()}${item.synopsis.length > 260 ? "…" : ""}` : `Related to ${item.source}, which is on your list.`;
    const reason = document.createElement("p");
    reason.className = "recommendation-reason";
    const ratingLabel = item.rating >= 8 ? "Highly rated" : item.rating >= 7 ? "Niche pick" : item.rating > 0 ? "Lower rated · ranked less often" : "Unscored · ranked less often";
    const creatorLabel = item.authors.length || item.staff.length ? " · creator or staff overlap" : "";
    reason.textContent = `${ratingLabel} · connected to ${item.source}${creatorLabel}${item.reviewText ? " · MAL reviews considered" : ""}`;
    body.append(rank, title, meta, synopsis, reason);
    card.append(coverFrame, body);
    grid.append(card);
  });
}

function normalizeAiringStatus(value) {
  const status = String(value || "").trim().toLowerCase();
  if (status.includes("currently airing") || status === "airing") return "Currently airing";
  if (status.includes("not yet aired") || status.includes("upcoming")) return "Upcoming";
  if (status.includes("finished airing") || status.includes("completed")) return "Completed";
  return "Status unavailable";
}

function showRecommendationError(message) {
  const state = document.querySelector("#recommendation-state");
  state.replaceChildren();
  const text = document.createElement("p");
  text.textContent = message;
  const link = document.createElement("a");
  link.href = "./";
  link.textContent = "Choose a public MAL profile";
  state.append(text, link);
  state.hidden = false;
}

function renderRecentList(entries, target, kind, recentOnly = true) {
  const container = document.querySelector(target);
  container.replaceChildren();
  const recent = [...entries]
    .filter((entry) => !recentOnly || entry.status !== (kind === "anime" ? "plan_to_watch" : "plan_to_read"))
    .sort((a, b) => dateValue(b.updatedAt || b.finishedAt) - dateValue(a.updatedAt || a.finishedAt))
    .slice(0, recentOnly ? 10 : undefined);
  if (!recent.length) {
    const empty = document.createElement("p");
    empty.className = "list-empty";
    empty.textContent = `No ${kind} entries were found on this public list.`;
    container.append(empty);
    return;
  }

  for (const entry of recent) {
    const card = document.createElement("article");
    card.className = "media-card";
    if (kind === "anime" && entry.id) {
      const malUrl = `https://myanimelist.net/anime/${encodeURIComponent(entry.id)}`;
      card.tabIndex = 0;
      card.setAttribute("role", "link");
      card.setAttribute("aria-label", `Open ${entry.title} on MyAnimeList`);
      card.addEventListener("click", (event) => {
        if (event.target.closest("a")) return;
        event.stopPropagation();
        window.open(malUrl, "_blank", "noopener,noreferrer");
      });
      card.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          window.open(malUrl, "_blank", "noopener,noreferrer");
        }
      });
    }
    const link = document.createElement("a");
    link.className = "media-cover-link";
    if (entry.id) {
      link.href = `https://myanimelist.net/${kind}/${encodeURIComponent(entry.id)}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("aria-label", `Open ${entry.title} on MyAnimeList`);
    }
    const cover = document.createElement("img");
    cover.className = "media-cover";
    cover.alt = `${entry.title} cover`;
    cover.loading = "lazy";
    if (entry.image) cover.src = entry.image;
    else cover.hidden = true;
    cover.addEventListener("error", () => { cover.hidden = true; });
    const placeholder = document.createElement("span");
    placeholder.className = "cover-placeholder";
    placeholder.textContent = kind === "anime" ? "✦" : "▤";
    link.append(cover, placeholder);

    const title = document.createElement("p");
    title.className = "media-title";
    title.textContent = entry.title;
    title.title = entry.title;
    const detail = document.createElement("p");
    detail.className = "media-detail";
    const status = entry.status ? entry.status.replaceAll("_", " ") : "List entry";
    const progressLabel = kind === "anime" ? "episodes" : "chapters";
    detail.textContent = entry.progress ? `${status} · ${entry.progress} ${progressLabel}` : status;
    const date = document.createElement("p");
    date.className = "media-date";
    date.textContent = entry.updatedAt
      ? `Updated ${formatDate(entry.updatedAt)}`
      : entry.finishedAt ? `Completed ${formatDate(entry.finishedAt)}` : "Date not listed";
    card.append(link, title, detail, date);
    container.append(card);
  }
}

function showProfileError(message) {
  const state = document.querySelector("#profile-state");
  state.replaceChildren();
  const card = document.createElement("div");
  card.className = "empty-state error-state";
  const paragraph = document.createElement("p");
  paragraph.textContent = message;
  card.append(paragraph);
  const link = document.createElement("a");
  link.href = "./";
  link.textContent = "Try another username";
  card.append(link);
  state.append(card);
  state.hidden = false;
}

function buildYearNavigation(earliestYear, latestYear) {
  const nav = document.querySelector("#year-nav");
  nav.replaceChildren();
  for (let year = latestYear; year >= earliestYear; year -= 1) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "year-button";
    button.textContent = String(year);
    button.dataset.year = String(year);
    button.setAttribute("aria-pressed", String(year === activeYear));
    button.addEventListener("click", () => {
      activeYear = year;
      for (const yearButton of nav.querySelectorAll(".year-button")) {
        yearButton.setAttribute("aria-pressed", String(Number(yearButton.dataset.year) === year));
      }
      const url = new URL(window.location.href);
      url.searchParams.set("year", String(year));
      window.history.replaceState({}, "", url);
      renderSelectedYear();
    });
    nav.append(button);
  }
}

function renderSelectedYear() {
  const animeForYear = animeEntries.filter((entry) => isCompletedEntry(entry) && yearFromDate(entry.finishedAt || entry.updatedAt) === activeYear);
  const mangaForYear = mangaEntries.filter((entry) => isCompletedEntry(entry) && yearFromDate(entry.finishedAt || entry.updatedAt) === activeYear);
  document.querySelector("#results-description").textContent = `${activeYear} · a year in anime and manga for @${currentUsername}`;
  document.querySelector("#anime-section-count").textContent = `${animeForYear.length} completed`;
  document.querySelector("#manga-section-count").textContent = `${mangaForYear.length} completed`;
  renderAnimeStats(animeForYear, activeYear);
  renderMangaStats(mangaForYear);
  renderTopList(animeForYear, "#anime-top-list", "anime");
  renderTopList(mangaForYear, "#manga-top-list", "manga");
  renderAnimeGenres(animeForYear, activeYear);
  updateDataNote(animeForYear, mangaForYear);
}

function renderAnimeStats(entries, year) {
  const rated = entries.filter((entry) => entry.score > 0);
  const episodes = entries.reduce((sum, entry) => sum + entry.progress, 0);
  document.querySelector("#stat-completed").textContent = entries.length.toLocaleString();
  document.querySelector("#stat-episodes").textContent = episodes.toLocaleString();
  document.querySelector("#stat-average").textContent = averageScore(rated);
  document.querySelector("#stat-scored-count").textContent = rated.length
    ? `from ${rated.length} MAL rating${rated.length === 1 ? "" : "s"}`
    : "no MAL ratings on these titles yet";
  renderMonthChart(entries, year);
}

function renderMangaStats(entries) {
  const rated = entries.filter((entry) => entry.score > 0);
  const chapters = entries.reduce((sum, entry) => sum + entry.progress, 0);
  document.querySelector("#stat-manga-completed").textContent = entries.length.toLocaleString();
  document.querySelector("#stat-chapters").textContent = chapters.toLocaleString();
  document.querySelector("#stat-manga-average").textContent = averageScore(rated);
  document.querySelector("#stat-manga-scored-count").textContent = rated.length
    ? `from ${rated.length} MAL rating${rated.length === 1 ? "" : "s"}`
    : "no MAL ratings on these titles yet";
  const top = [...rated].sort(compareByScore)[0];
  document.querySelector("#manga-top-title").textContent = top?.title || "No ratings yet";
  document.querySelector("#manga-top-score").textContent = top ? `Your score: ${top.score}/10` : "Highest score this year";
}

function renderMonthChart(entries, year) {
  const chart = document.querySelector("#month-chart");
  chart.replaceChildren();
  const months = Array.from({ length: 12 }, (_, index) => ({
    label: new Intl.DateTimeFormat(undefined, { month: "short" }).format(new Date(year, index, 1)),
    count: 0,
  }));
  for (const entry of entries) {
    const date = parseDate(entry.finishedAt || entry.updatedAt);
    if (date && date.getFullYear() === year) months[date.getMonth()].count += 1;
  }
  const maxCount = Math.max(1, ...months.map((month) => month.count));
  chart.setAttribute("aria-label", `Anime completed by month in ${year}: ${months.map((month) => `${month.label}: ${month.count}`).join(", ")}`);
  for (const month of months) {
    const row = document.createElement("div");
    row.className = "month-row";
    const label = document.createElement("span");
    label.className = "month-label";
    label.textContent = month.label;
    const track = document.createElement("span");
    track.className = "month-track";
    const bar = document.createElement("span");
    bar.className = "month-bar";
    bar.style.width = month.count ? `${Math.max(4, (month.count / maxCount) * 100)}%` : "0%";
    track.append(bar);
    const count = document.createElement("span");
    count.className = "month-count";
    count.textContent = String(month.count);
    row.append(label, track, count);
    chart.append(row);
  }
}

function renderTopList(entries, target, kind) {
  const container = document.querySelector(target);
  container.replaceChildren();
  const topTen = [...entries].sort(compareByScore).slice(0, 10);
  if (!topTen.length) {
    const empty = document.createElement("p");
    empty.className = "list-empty";
    empty.textContent = `No ${kind} marked completed with a completion date in ${activeYear}.`;
    container.append(empty);
    return;
  }

  for (const [index, entry] of topTen.entries()) {
    const card = document.createElement("article");
    card.className = "media-card";
    const link = document.createElement("a");
    link.className = "media-cover-link";
    if (entry.id) {
      link.href = `https://myanimelist.net/${kind}/${encodeURIComponent(entry.id)}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("aria-label", `Open ${entry.title} on MyAnimeList`);
    } else {
      link.removeAttribute("href");
    }
    const cover = document.createElement("img");
    cover.className = "media-cover";
    cover.alt = `${entry.title} cover`;
    cover.loading = "lazy";
    if (entry.image) cover.src = entry.image;
    else cover.hidden = true;
    cover.addEventListener("error", () => { cover.hidden = true; });
    const placeholder = document.createElement("span");
    placeholder.className = "cover-placeholder";
    placeholder.textContent = "✦";
    link.append(cover, placeholder);

    const rank = document.createElement("span");
    rank.className = "media-rank";
    rank.textContent = `#${String(index + 1).padStart(2, "0")}`;
    const title = document.createElement("p");
    title.className = "media-title";
    title.textContent = entry.title;
    title.title = entry.title;
    const detail = document.createElement("p");
    detail.className = "media-detail";
    detail.textContent = entry.score ? `Your score · ${entry.score}/10` : "Not scored on MAL";
    const date = document.createElement("p");
    date.className = "media-date";
    date.textContent = entry.finishedAt
      ? `Completed ${formatDate(entry.finishedAt)}`
      : `List updated ${formatDate(entry.updatedAt)}`;
    card.append(link, rank, title, detail, date);
    container.append(card);
  }
}

async function renderAnimeGenres(entries, year) {
  const genreName = document.querySelector("#stat-favorite-genre");
  const genreCaption = document.querySelector("#stat-favorite-genre-count");
  const thisRun = ++genreRun;
  if (!entries.length) {
    genreName.textContent = "—";
    genreCaption.textContent = "No anime to compare yet";
    return;
  }

  genreName.textContent = "Finding…";
  genreCaption.textContent = "Checking the anime you completed";
  const details = await Promise.all(entries.map((entry) => entry.id ? getAnimeDetails(entry.id).catch(() => null) : null));
  if (thisRun !== genreRun || activeYear !== year) return;

  const counts = new Map();
  for (const detail of details) {
    for (const genre of detail?.genres || []) counts.set(genre, (counts.get(genre) || 0) + 1);
  }
  const favorite = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  if (!favorite) {
    genreName.textContent = "Unavailable";
    genreCaption.textContent = "Could not load genre details for this year";
    return;
  }
  genreName.textContent = favorite[0];
  genreCaption.textContent = `Appeared in ${favorite[1]} of your completed anime`;
}

async function getAnimeDetails(id) {
  const cached = readAnimeDetailsCache()[id];
  const cacheFresh = cached && Date.now() - cached.cachedAt < 30 * 24 * 60 * 60 * 1000;
  if (cacheFresh) return cached;
  if (animeDetailPromises.has(String(id))) return animeDetailPromises.get(String(id));

  const url = `https://jikan.lucashdo.com/v1/anime/${encodeURIComponent(id)}`;
  const promise = (async () => {
    let response = await fetchThrottled(url);
    if (response.status === 429) {
      await wait(1000);
      response = await fetchThrottled(url);
    }
    if (!response.ok) throw new Error(`Anime detail request failed (${response.status})`);
    const result = await response.json();
    const data = result.data || result;
    const detail = {
      genres: (data.genres || []).map((genre) => typeof genre === "string" ? genre : genre?.name).filter(Boolean),
      rating: data.rating || data.age_rating || "",
      image: data.images?.jpg?.image_url || data.images?.webp?.image_url ||
        data.main_picture?.medium || data.main_picture?.large || data.imageUrl || "",
      cachedAt: Date.now(),
    };
    const cache = readAnimeDetailsCache();
    cache[id] = detail;
    writeAnimeDetailsCache(cache);
    return detail;
  })();
  animeDetailPromises.set(String(id), promise);
  try { return await promise; }
  finally { animeDetailPromises.delete(String(id)); }
}

async function loadUserPosterBackdrop(entries) {
  const currentImages = readSafePosterCache();
  if (currentImages.length >= 150) return;

  const candidates = [...entries]
    .filter((entry) => entry.id && entry.image)
    .sort(compareByScore)
    .slice(0, 683);
  const safeImages = [];
  let cursor = 0;
  const workers = Array.from({ length: Math.min(3, candidates.length) }, async () => {
    while (cursor < candidates.length && safeImages.length < 160) {
      const entry = candidates[cursor++];
      try {
        const detail = await getAnimeDetails(entry.id);
        if (isSafeRating(detail.rating)) {
          const image = safeImageUrl(detail.image || entry.image);
          if (image) safeImages.push(image);
        }
      } catch {
        // An unavailable or unrated title is skipped so the backdrop stays conservative.
      }
    }
  });
  await Promise.all(workers);
  const uniqueImages = [...new Set(safeImages)].slice(0, 160);
  if (uniqueImages.length) {
    writeSafePosterCache(uniqueImages);
    drawPosterBackdrop(uniqueImages);
  }
}

function isSafeRating(rating) {
  const code = String(rating || "").split("-")[0].trim().toUpperCase();
  return ["G", "PG", "PG-13"].includes(code);
}

function safeImageUrl(image) {
  try {
    const url = new URL(image);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function readAnimeDetailsCache() {
  try { return JSON.parse(localStorage.getItem("mal-analyzer-anime-details") || "{}"); }
  catch { return {}; }
}

function writeAnimeDetailsCache(cache) {
  try { localStorage.setItem("mal-analyzer-anime-details", JSON.stringify(cache)); }
  catch { /* Caching is optional. */ }
}

function readSafePosterCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(safePosterCacheKey()) || "[]");
    return Array.isArray(cached) ? cached.filter((image) => safeImageUrl(image)) : [];
  } catch { return []; }
}

function writeSafePosterCache(images) {
  try { localStorage.setItem(safePosterCacheKey(), JSON.stringify(images)); }
  catch { /* Caching is optional. */ }
}

function safePosterCacheKey() {
  return `mal-analyzer-safe-posters-v3:${currentUsername.toLowerCase()}`;
}

function drawCachedPosterBackdrop() {
  const images = readSafePosterCache();
  if (images.length) drawPosterBackdrop(images);
}

function drawPosterBackdrop(images) {
  const rowIds = ["poster-row-one", "poster-row-two", "poster-row-three", "poster-row-four"];
  const cleanImages = [...new Set(images.filter((src) => safeImageUrl(src)))];
  if (!cleanImages.length) return;
  rowIds.forEach((id, rowIndex) => {
    const track = document.querySelector(`#${id}`);
    if (!track) return;
    track.replaceChildren();
    const group = document.createElement("div");
    group.className = "poster-group";
    // Give each row its own slice of posters so adjacent rows do not repeat
    // the same anime in the same order.
    const rowImages = cleanImages.filter((_, imageIndex) => imageIndex % rowIds.length === rowIndex);
    rowImages.forEach((src) => {
      const frame = document.createElement("span");
      frame.className = "poster-frame";
      const image = document.createElement("img");
      image.src = src;
      image.alt = "";
      image.loading = "eager";
      image.decoding = "async";
      image.draggable = false;
      frame.append(image);
      group.append(frame);
    });
    track.append(group, group.cloneNode(true));
  });
}

function setupMotionToggle() {
  const toggle = document.querySelector(".motion-toggle");
  if (!toggle) return;
  toggle.addEventListener("click", () => {
    const paused = document.body.classList.toggle("poster-paused");
    toggle.setAttribute("aria-pressed", String(paused));
    toggle.setAttribute("aria-label", paused ? "Resume background animation" : "Pause background animation");
    toggle.textContent = paused ? "▶" : "Ⅱ";
  });
}

async function fetchThrottled(url) {
  let release;
  const previous = detailRequestGate;
  detailRequestGate = new Promise((resolve) => { release = resolve; });
  await previous;
  const delay = Math.max(0, nextDetailRequestAt - Date.now());
  if (delay) await wait(delay);
  nextDetailRequestAt = Date.now() + 350;
  release();
  return fetch(url);
}

function readGenreCache() {
  try { return JSON.parse(localStorage.getItem("mal-analyzer-genre-cache") || "{}"); }
  catch { return {}; }
}

function writeGenreCache(cache) {
  try { localStorage.setItem("mal-analyzer-genre-cache", JSON.stringify(cache)); }
  catch { /* Storage may be disabled; genre results still work for this page. */ }
}

async function fetchMediaList(username, kind) {
  const endpoint = `https://jikan.lucashdo.com/v1/users/${encodeURIComponent(username)}/${kind}list`;
  const allEntries = [];
  for (let page = 1; page <= 20; page += 1) {
    const url = new URL(endpoint);
    url.searchParams.set("page", String(page));
    url.searchParams.set("limit", "300");
    let response;
    try { response = await fetch(url); }
    catch { throw new Error("Could not reach the profile data service. Check your connection and try again."); }

    let result;
    try { result = await response.json(); } catch { result = null; }
    if (response.status === 404) throw new Error("That username was not found. Check the spelling and try again.");
    if (response.status === 403) throw new Error(`This ${kind} list may be private, so it can’t be read here.`);
    if (response.status === 429) throw new Error("The profile data service is rate limiting requests. Wait a little and try again.");
    if (!response.ok) {
      const detail = result?.message || result?.error?.message || result?.error?.code || "";
      throw new Error(`The profile data service returned HTTP ${response.status}.${detail ? ` ${detail}` : ""}`);
    }
    if (!Array.isArray(result?.data)) throw new Error("The profile data service returned an unexpected response.");
    allEntries.push(...result.data);
    // jikan-edge wraps pagination under `meta`; the old Jikan shape used a
    // top-level `pagination` object. Accept both so later list pages are read.
    const hasNextPage = result.meta?.pagination?.hasNextPage ??
      result.meta?.pagination?.has_next_page ??
      result.pagination?.has_next_page ??
      result.pagination?.hasNextPage;
    if (result.data.length === 0 || hasNextPage === false || (hasNextPage == null && result.data.length < 300)) break;
  }
  return allEntries;
}

function normalizeEntry(rawEntry, kind) {
  const node = rawEntry?.node || rawEntry?.anime || rawEntry?.manga || rawEntry;
  const status = rawEntry?.list_status || rawEntry?.listStatus || rawEntry;
  if (!node || !status) return null;
  const image = node.images?.jpg?.image_url || node.images?.webp?.image_url ||
    node.main_picture?.medium || node.main_picture?.large || node.imageUrl || "";
  return {
    id: node.mal_id || node.malId || node.id,
    title: node.title || node.name || "Untitled",
    mediaType: node.type || node.media_type || "",
    image,
    status: normalizeStatus(status.status),
    score: Number(status.score || 0),
    progress: Number(kind === "manga"
      ? status.chapters_read || status.chaptersRead || status.progress || status.total || node.num_chapters || node.numChapters || 0
      : status.episodes_watched || status.episodesWatched || status.progress || status.total || node.num_episodes || node.numEpisodes || 0),
    finishedAt: status.finish_date || status.finishDate || status.finishedAt || status.finished_at || "",
    updatedAt: status.updated_at || status.updatedAt || "",
  };
}

function normalizeStatus(value) {
  const status = String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return ["completed", "complete", "finished"].includes(status) ? "completed" : status;
}

function isCompletedEntry(entry) {
  // MAL exports and API wrappers sometimes disagree on status spelling. A saved
  // finish date is also authoritative, including for one-episode movies.
  return entry.status === "completed" || Boolean(parseDate(entry.finishedAt));
}

function compareByScore(a, b) {
  return b.score - a.score || dateValue(b.finishedAt || b.updatedAt) - dateValue(a.finishedAt || a.updatedAt) || a.title.localeCompare(b.title);
}

function averageScore(entries) {
  return entries.length
    ? (entries.reduce((sum, entry) => sum + entry.score, 0) / entries.length).toFixed(1)
    : "—";
}

function updateDataNote(anime, manga) {
  const allEntries = [...animeEntries, ...mangaEntries];
  const updateFallbacks = allEntries.filter((entry) => isCompletedEntry(entry) && !parseDate(entry.finishedAt) && parseDate(entry.updatedAt)).length;
  const dateUnavailable = allEntries.filter((entry) => isCompletedEntry(entry) && !parseDate(entry.finishedAt) && !parseDate(entry.updatedAt)).length;
  let note = "Based on completion dates and scores saved on your public MyAnimeList lists. Top 10 lists are ranked by your score.";
  if (updateFallbacks) note += ` ${updateFallbacks} entr${updateFallbacks === 1 ? "y was" : "ies were"} grouped by last list update because MAL had no completion date.`;
  if (dateUnavailable) note += ` ${dateUnavailable} completed entr${dateUnavailable === 1 ? "y has" : "ies have"} no usable date and can’t be assigned to a year.`;
  if (!anime.length && !manga.length) note += ` No dated completions were found for ${activeYear}.`;
  document.querySelector("#data-note").textContent = note;
}

function yearFromDate(value) {
  const date = parseDate(value);
  return date ? date.getFullYear() : null;
}

function parseDate(value) {
  if (!value) return null;
  const match = String(value).trim().match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/);
  if (!match) return null;
  const [, year, month = "1", day = "1"] = match;
  const numericYear = Number(year);
  const numericMonth = Number(month);
  const numericDay = Number(day);
  if (numericMonth < 1 || numericMonth > 12 || numericDay < 1 || numericDay > 31) return null;
  const date = new Date(numericYear, numericMonth - 1, numericDay);
  if (date.getFullYear() !== numericYear || date.getMonth() !== numericMonth - 1 || date.getDate() !== numericDay) return null;
  return Number.isNaN(date.getTime()) ? null : date;
}

function dateValue(value) {
  return parseDate(value)?.getTime() || 0;
}

function formatDate(value) {
  const date = parseDate(value);
  if (!date) return "Date not listed";
  return new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(date);
}

function getErrorMessage(error) {
  return error instanceof Error ? error.message : "The anime list could not be loaded.";
}

function showError(message) {
  const state = document.querySelector("#results-state");
  state.replaceChildren();
  const card = document.createElement("div");
  card.className = "empty-state error-state";
  const paragraph = document.createElement("p");
  paragraph.textContent = message;
  card.append(paragraph);
  const link = document.createElement("a");
  link.href = "./";
  link.textContent = "Try another username";
  card.append(link);
  state.append(card);
  state.hidden = false;
  document.querySelector("#results-description").textContent = "We couldn’t build this recap.";
  document.querySelector("#year-nav").hidden = true;
  document.querySelector("#wrapped-dashboard").hidden = true;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

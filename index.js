let activeUsersByHost = new Map();

document.addEventListener('DOMContentLoaded', async () => {
  // Restore and remember whether the intro text is expanded
  const overview = document.getElementById('overview');
  overview.open = loadOverviewOpen();
  overview.addEventListener('toggle', () => rememberOverviewOpen(overview.open));

  // Fetch instance info
  // TODO maybe make it actually async
  let csv;
  try {
    csv = await loadCSV('https://arewedecentralizedyet.online/data/fedi-mau/latest');
  } catch (error) {
    const errDiv = document.getElementById("errors");
    errDiv.style.display = "block";
    errDiv.textContent = "Could not load the instance list, please try again later";
    return;
  }

  // Clean instance list (strip zero, empty, malformed numbers)
  const cleaned = csv.filter((inst) => {
    const users = Number(inst.active_month);
    return users > 0;
  });

  cleaned.sort((a, b) => Number(b.active_month) - Number(a.active_month));

  const totalUsers = cleaned.reduce((sum, inst) => sum + Number(inst.active_month), 0);
  console.log('Total users: ' + totalUsers);
  
  activeUsersByHost = new Map(
    cleaned.map((inst) => [inst.hostname, Number(inst.active_month)])
  );

  pickServers(cleaned);
  restoreServers();

  // URL fragment params override saved/random per field, but are not persisted
  const fromUrl = parseUrlParams();
  fromUrl.servers.forEach((host, i) => {
    if (!host || i > 2) return;
    const input = document.getElementById('server' + (i + 1));
    input.value = host;
    setActiveCount(input, document.getElementById('results' + (i + 1)));
  });

  // Prefill the hashtag: URL first (shown with a leading #), then saved, then random
  document.getElementById('hashtag').value =
    (fromUrl.tag ? '#' + fromUrl.tag.replace(/^#+/, '') : '') || loadSavedHashtag() || randomHashtag();

  document.getElementById('submit').addEventListener('click', () => {
    const hashtag = document.getElementById('hashtag').value;
    const servers = ['server1', 'server2', 'server3']
      .map((id) => document.getElementById(id).value);
    const divs = ['results1', 'results2', 'results3']
      .map((id) => document.getElementById(id));

    populatePage(hashtag, servers, divs);
  });

  document.getElementById('randomize').addEventListener('click', () => {
    // "New Servers" is the explicit way to opt back into random picks
    forgetServers();
    pickServers(cleaned);
  });

  document.getElementById('randomizeHashtag').addEventListener('click', () => {
    const tag = randomHashtag();
    document.getElementById('hashtag').value = tag;
    // "New Hashtag" is a one-off random pick, so clear any saved tag rather than
    // persisting it (mirrors "New Servers"); stale counts no longer apply either
    hideTagData();
    forgetHashtag();
  });

  document.getElementById('copyLink').addEventListener('click', async (e) => {
    const btn = e.target;
    try {
      await navigator.clipboard.writeText(buildShareUrl());
      const original = btn.value;
      btn.value = "Copied!";
      setTimeout(() => { btn.value = original; }, 1500);
    } catch (err) {
      console.log(err);
    }
  });

  function setActiveCount(input, div) {
    const server = input.value.trim();
    const active = activeUsersByHost.get(server);
    div.querySelector('.users').textContent =
      active !== undefined ? active.toLocaleString() : 'unknown';
    // The old tag counts belong to the previous server, so hide them
    div.querySelector('.tagdata').style.display = "none";
  }

  // Restore any server boxes the user customized on a previous visit; boxes
  // they never touched keep the random pick that pickServers() just made
  function restoreServers() {
    const saved = loadSavedServers();
    for (const id of ['server1', 'server2', 'server3']) {
      if (saved[id] === undefined) continue;
      const input = document.getElementById(id);
      input.value = saved[id];
      setActiveCount(input, document.getElementById(id.replace('server', 'results')));
    }
  }

  document.getElementById('server1').addEventListener('change', (e) => {
    setActiveCount(e.target, document.getElementById("results1"));
    rememberServer(e.target.id, e.target.value);
  });
  document.getElementById('server2').addEventListener('change', (e) => {
    setActiveCount(e.target, document.getElementById("results2"));
    rememberServer(e.target.id, e.target.value);
  });
  document.getElementById('server3').addEventListener('change', (e) => {
    setActiveCount(e.target, document.getElementById("results3"));
    rememberServer(e.target.id, e.target.value);
  });

  // Editing the hashtag means the shown counts no longer apply; also remember
  // it so we can prefill it on the next visit
  document.getElementById('hashtag').addEventListener('input', (e) => {
    hideTagData();
    rememberHashtag(e.target.value);
  });

});

function pickServers(csv) {
  // New servers means any counts we're showing are stale
  hideTagData();

  // Masto only for selecting instances
  const mastodon = csv.filter((inst) => inst.software === 'mastodon');

  // Don't select the smallest instances, load is more likely to be a problem for them,
  // even though this should be a pretty lightweight call
  const eligible = mastodon.filter((inst) => Number(inst.active_month) > 10);

  const SMALL_MAX = 100;     // small: 1–100 users
  const MID_MIN   = 200;    
  const MID_MAX   = 5000;    // mid:  201–5000 users   (adjust to taste)

  const small = eligible.filter((i) => Number(i.active_month) <= SMALL_MAX);
  const mid   = eligible.filter((i) => {
    const u = Number(i.active_month);
    return u > MID_MIN && u <= MID_MAX;
  });

  const pickRandom = (arr) =>
    arr.length ? arr[Math.floor(Math.random() * arr.length)] : null;

  const randomSmall = pickRandom(small);
  const randomMid   = pickRandom(mid);

  console.log('Small:', randomSmall?.hostname, randomSmall?.active_month);
  console.log('Mid:',   randomMid?.hostname,   randomMid?.active_month);

  // Any of these picks can come up empty, so fill in what we have and
  // fall back to 'unknown' for the user count rather than throwing
  const setServer = (serverId, resultsId, inst) => {
    document.getElementById(serverId).value = inst?.hostname ?? '';
    document.getElementById(resultsId).querySelector('.users').textContent =
      inst ? Number(inst.active_month).toLocaleString() : 'unknown';
  };

  setServer('server1', 'results1', mastodon[0]);
  setServer('server2', 'results2', randomMid);
  setServer('server3', 'results3', randomSmall);

}

function hideTagData() {
    // Hide the per-server tag counts in every column
    document.querySelectorAll('.tagdata').forEach((d) => d.style.display = "none");
}

// The user's own server choices are remembered across visits in localStorage,
// keyed by the input's id (e.g. { server1: "mastodon.social" })
const SAVED_SERVERS_KEY = "tag-explorer.servers";

function loadSavedServers() {
    try {
        return JSON.parse(localStorage.getItem(SAVED_SERVERS_KEY)) || {};
    } catch (e) {
        return {};
    }
}

function rememberServer(id, value) {
    const saved = loadSavedServers();
    saved[id] = value;
    try {
        localStorage.setItem(SAVED_SERVERS_KEY, JSON.stringify(saved));
    } catch (e) {
        // Private mode or full storage: not fatal, we just won't remember
    }
}

function forgetServers() {
    try {
        localStorage.removeItem(SAVED_SERVERS_KEY);
    } catch (e) {
        // ignore
    }
}

// Hashtags offered by the "New Hashtag" button
const RANDOM_HASHTAGS = ["#caturday", "#silentSunday",  "#mosstodon", "#bloomscrolling", "#fediverse", "#mastodon", "#throwbackThursday", "#fensterFreitag", "#catsOfMastodon", "#dogsOfMastodon"];

function randomHashtag() {
    return RANDOM_HASHTAGS[Math.floor(Math.random() * RANDOM_HASHTAGS.length)];
}

function parseUrlParams() {
    const params = new URLSearchParams(location.hash.slice(1));
    const servers = (params.get('servers') || '').split(',').map((s) => s.trim());
    return { tag: (params.get('tag') || '').trim(), servers };
}

function buildShareUrl() {
    const tag = document.getElementById('hashtag').value.trim().replace(/^#/, '');
    const servers = ['server1', 'server2', 'server3']
        .map((id) => document.getElementById(id).value.trim())
        .filter((s) => s);
    const params = [];
    if (tag) params.push('tag=' + tag);
    if (servers.length) params.push('servers=' + servers.join(','));
    const base = location.href.split('#')[0];
    return params.length ? base + '#' + params.join('&') : base;
}

// Hostname sanity check: dot-separated labels of letters/digits/hyphens. Keeps a
// crafted value (from the URL, a saved value, or typing) from injecting a path or
// scheme into the "https://" + server URL we fetch.
function isValidHostname(host) {
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host);
}

// Only trust http(s) links from a server's JSON, so a hostile server can't slip
// a javascript: URL into the "see examples" link.
function safeUrl(url) {
    try {
        const u = new URL(url);
        if (u.protocol === "http:" || u.protocol === "https:") return u.href;
    } catch (e) {
        // not a parseable URL
    }
    return "#";
}

// The last hashtag the user typed, remembered across visits
const SAVED_HASHTAG_KEY = "tag-explorer.hashtag";

function loadSavedHashtag() {
    try {
        return localStorage.getItem(SAVED_HASHTAG_KEY) || "";
    } catch (e) {
        return "";
    }
}

function rememberHashtag(value) {
    try {
        localStorage.setItem(SAVED_HASHTAG_KEY, value);
    } catch (e) {
        // Private mode or full storage: not fatal, we just won't remember
    }
}

function forgetHashtag() {
    try {
        localStorage.removeItem(SAVED_HASHTAG_KEY);
    } catch (e) {
        // ignore
    }
}

// Whether the intro text is expanded, remembered across visits (defaults to open)
const OVERVIEW_OPEN_KEY = "tag-explorer.overviewOpen";

function loadOverviewOpen() {
    try {
        const saved = localStorage.getItem(OVERVIEW_OPEN_KEY);
        return saved === null ? true : saved === "true";
    } catch (e) {
        return true;
    }
}

function rememberOverviewOpen(open) {
    try {
        localStorage.setItem(OVERVIEW_OPEN_KEY, open);
    } catch (e) {
        // Private mode or full storage: not fatal, we just won't remember
    }
}

function reset() {
    // Make everything invisible again
    var resetme = document.getElementsByClassName('resetInvis');
    for (i=0; i< resetme.length; i++){
        console.log("resetInvis");
        resetme.item(i).style.display = "none";
    }
}

function startLoading(what) {
    document.getElementById("loadWhat").textContent = what;
    document.getElementById("loading").style.display = "block";
}

function stopLoading() {
    document.getElementById("loading").style.display = "none";
}

async function loadCSV(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  return parseCSV(text);
}

function parseCSV(text) {
  const lines = text.trim().split('\n');
  const headers = lines[0].split(',').map((h) => h.trim());

  return lines.slice(1).map((line) => {
    const values = line.split(',');
    return Object.fromEntries(
      headers.map((header, i) => [header, values[i]?.trim()])
    );
  });
}

function formatPercent(numerator, denominator) {
  // Guard against no data at all (every server failed), which leaves max at 0
  if (!denominator) return formatPercent(0, 1);
  return (numerator / denominator).toLocaleString(undefined, {
    style: 'percent',
    maximumFractionDigits: 1,
  });
}

// Wrapper so that we can disable the buttons and re-enable them when the
// main function exits for any reasons
async function populatePage(hashtag, servers, divs) {
    const buttons = ["submit", "randomize", "randomizeHashtag"];
    const setDisabled = (state) =>
      buttons.forEach((id) => document.getElementById(id).disabled = state);

    setDisabled(true);
    try {
      await getHashtag(hashtag, servers, divs);
    } finally {
      setDisabled(false);
    }
}

async function getHashtag(hashtag, servers, divs) {
  // Clear out everything in case we were displaying a previous user
  reset();

  errDiv = document.getElementById("errors");
  errDiv.style.display = "none";
  try {
    hashtag = checkHashtag(hashtag);
  } catch (error) {
    errDiv.style.display = "block";
    errDiv.textContent = "Enter a Fediverse hashtag"
    return;
  }

  console.log("Fetching info for hashtag " + hashtag)
  console.log(divs);

  var max = 0;
  counts = [];

  for (let i = 0; i < servers.length; i++) {
    const server = servers[i].trim();
    const div = divs[i];

    // Don't fetch a value that isn't a plain hostname
    if (!isValidHostname(server)) {
      if (server) {
        errDiv.style.display = "block";
        errDiv.textContent = "That doesn't look like a valid server: " + server;
      }
      counts[i] = 0;
      continue;
    }

    console.log("Contacting " + server);
    // TODO: Looks like webfinger wants me to provide a username or something? Revisit later.
    // Check for webfinger to see if the actual API is somewhere else
    //startLoading("Webfinger");
    //const server = await resolveWebfingerHost(domain);
    //console.log("Actual server is " + server);
    //stopLoading();
    
    startLoading("data from " + server);
    result = "";
    try {
      const url = "https://" + server + TAGS_ENDPOINT + "/" + hashtag;
      console.log(url);
      const response = await fetch(url);
      if (response.status === 429) {
        // Mastodon rate limited us; say so distinctly and skip this server
        errDiv.style.display = "block";
        errDiv.textContent = "Hit rate limit on " + server + ", try again later";
        counts[i] = 0;
        continue;
      }
      if (!response.ok) throw new Error("HTTP " + response.status);
      result = await response.json();
    } catch (error) {
      console.log(error);
      errDiv.style.display = "block";
      errDiv.textContent = "Error fetching data from " + server + ", try another server";
      // Nothing to show for this server, but keep going with the others
      counts[i] = 0;
      continue;
    } finally {
      stopLoading();
    }

    // A server can answer without giving us the tag history we expect
    if (!Array.isArray(result.history)) {
      errDiv.style.display = "block";
      errDiv.textContent = server + " returned unexpected data (only Mastodon servers are supported)";
      counts[i] = 0;
      continue;
    }

    const total = result.history.reduce((sum, day) => sum + parseInt(day.uses, 10), 0);
    if (total > max) {
      max = total;
    }
    counts[i] = total;

    console.log(total);
    const span = div.querySelector('.count');  // scoped to THIS div
    span.textContent = Number(total).toLocaleString();
    const a = div.querySelector('.examples');  // scoped to THIS div
    a.href = safeUrl(result.url);
    div.querySelector('.tagdata').style.display = "block";  // we have data, show it
  }

  console.log(counts);
  for (let i = 0; i < servers.length; i++) {
    const div = divs[i];
    const count = counts[i];
    const pct = div.querySelector('.pct');  // scoped to THIS div
    console.log("c:" + count, "m:" + max);
    pct.textContent = formatPercent(count,max);
  }

  return;
}

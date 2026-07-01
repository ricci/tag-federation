let activeUsersByHost = new Map();

document.addEventListener('DOMContentLoaded', async () => {
  // Fetch instance info
  // TODO error handling and maybe make it actually async
  const csv = await loadCSV('https://arewedecentralizedyet.online/data/fedi-mau/latest');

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
  
  document.getElementById('submit').addEventListener('click', () => {
    const hashtag = document.getElementById('hashtag').value;
    const servers = ['server1', 'server2', 'server3']
      .map((id) => document.getElementById(id).value);
    const divs = ['results1', 'results2', 'results3']
      .map((id) => document.getElementById(id));

    populatePage(hashtag, servers, divs);
  });

  document.getElementById('randomize').addEventListener('click', () => {
    pickServers(cleaned);
  });

  function setActiveCount(e, div) {
    const server = e.target.value.trim();
    const active = activeUsersByHost.get(server);
    div.querySelector('.users').textContent =
      active !== undefined ? active.toLocaleString() : 'unknown';
  }

  document.getElementById('server1').addEventListener('change', (e) => {
    setActiveCount(e,document.getElementById("results1"));
  });
  document.getElementById('server2').addEventListener('change', (e) => {
    setActiveCount(e,document.getElementById("results2"));
  });
  document.getElementById('server3').addEventListener('change', (e) => {
    setActiveCount(e,document.getElementById("results3"));
  });

});

function pickServers(csv) {
  // Masto only for selecting instances
  const mastodon = csv.filter((inst) => inst.software === 'mastodon');

  // Don't select the smallest instances, load is more likely to be a problem for them,
  // even though this should be a pretty lightweight call
  const eligible = mastodon.filter((inst) => Number(inst.active_month) > 10);

  const SMALL_MAX = 100;     // small: 1–100 users
  const MID_MAX   = 5000;    // mid:  101–5000 users   (adjust to taste)

  const small = eligible.filter((i) => Number(i.active_month) <= SMALL_MAX);
  const mid   = eligible.filter((i) => {
    const u = Number(i.active_month);
    return u > SMALL_MAX && u <= MID_MAX;
  });

  const pickRandom = (arr) =>
    arr.length ? arr[Math.floor(Math.random() * arr.length)] : null;

  const randomSmall = pickRandom(small);
  const randomMid   = pickRandom(mid);

  console.log('Small:', randomSmall?.hostname, randomSmall?.active_month);
  console.log('Mid:',   randomMid?.hostname,   randomMid?.active_month);

  document.getElementById('server1').value = mastodon[0].hostname;
  document.getElementById('results1').querySelector('.users').textContent = Number(mastodon[0].active_month).toLocaleString();
  document.getElementById('server2').value = randomMid?.hostname;
  document.getElementById('results2').querySelector('.users').textContent = Number(randomMid.active_month).toLocaleString();
  document.getElementById('server3').value = randomSmall?.hostname;
  document.getElementById('results3').querySelector('.users').textContent = Number(randomSmall.active_month).toLocaleString();

}

function reset() {
    // Make everything invisible again
    var resetme = document.getElementsByClassName('resetInvis');
    for (i=0; i< resetme.length; i++){
        console.log("resetInvis");
        resetme.item(i).style.display = "none";
    }
    // Remove contents of table bodies
    var tbodies = document.getElementsByClassName('resetClear');
    for (i=0; i< tbodies.length; i++){
        console.log("resetBody");
        tbodies.item(i).textContent =  '';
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
  return (numerator / denominator).toLocaleString(undefined, {
    style: 'percent',
    maximumFractionDigits: 1,
  });
}

// Wrapper so that we can disable the button and re-enable it the 
// main function exits for any reasons
async function populatePage(hashtag, servers, divs) {
    document.getElementById("submit").disabled = true;
    await getHashtag(hashtag, servers, divs);
    document.getElementById("submit").disabled = false;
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
    const server = servers[i];
    const div = divs[i];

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
      result = await response.json();
    } catch (error) {
      errDiv.style.display = "block";
      errDiv.textContent = "Error fetching data from server " + server + "(note: only Mastodon servers supported for now)";
    } finally {
      stopLoading();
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
    a.href = result.url;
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

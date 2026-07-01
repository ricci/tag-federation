document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('submit').addEventListener('click', () => {
    const hashtag = document.getElementById('hashtag').value;
    const servers = ['server1', 'server2', 'server3']
      .map((id) => document.getElementById(id).value);
    const divs = ['results1', 'results2', 'results3']
      .map((id) => document.getElementById(id));

    populatePage(hashtag, servers, divs);
  });
});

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
    
    startLoading("Server " + server);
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
    console.log(total);
    const span = div.querySelector('.count');  // scoped to THIS div
    span.textContent = total;

  }
  return;

  startLoading("Account");
  try {
    const url = "https://" + server + SEARCH_ENDPOINT + '?type=accounts&resolve=false&limit=1&q=' + id;
    const response = await fetch(url, {headers});
    const result = await response.json();
    const account = result.accounts[0];
    var accountId = account.id;
  } catch (error) {
    errDiv.style.display = "block";
    errDiv.textContent = "Error fetching account (note: only Mastodon accounts supported for now)";
    return;
  } finally {
      stopLoading();
  }

  populateUser();

  const endpoints = [
      ["instance", INSTANCE_ENDPOINT],
      ["peers", PEERS_ENDPOINT],
      ["activity", ACTIVITY_ENDPOINT],
      ["rules", RULES_ENDPOINT],
      ["blocks", BLOCKS_ENDPOINT]
  ];

  const instance = {};
  for (const [name,endpoint] of endpoints) {
      startLoading("Server " + name);
      try {
          const url = "https://" + server + endpoint;
          const response = await fetch(url,{headers});
          instance[name] = await response.json();
      } catch {
          // We let these go, because some servers reject certain endpoints
      }
      stopLoading();
  }


  populateInstance(instance);

  const baseUrl = "https://" + server;

  try {
    startLoading("Followers");
    var followers = await fetchAllFollowers({baseUrl, accountId, token});
  } catch (error) {
    errDiv.style.display = "block";
    errDiv.textContent = "Can't fetch followers: " + error;
    return;
  } finally {
    stopLoading();
  }
  const followers_hist = populateFollowers(followers,domain);

  try {
    startLoading("Follows");
    var following = await fetchAllFollowing({baseUrl, accountId, token});
  } catch (error) {
    errDiv.style.display = "block";
    errDiv.textContent = "Can't fetch following: " + error;
    return;
  } finally {
    stopLoading();
  }
  const following_hist = populateFollowing(following,domain);

  if (followers.length > 0 || following.length > 0) {
    populateComparison(followers,followers_hist,following,following_hist,domain);
  }

  if (token) {
    try {
      startLoading("Timeline");
      var posts = await fetchLastNHoursStatuses(baseUrl, token, 24);
    } catch (error) {
      errDiv.style.display = "block";
      errDiv.textContent = "Can't fetch timeline: " + error;
      return;
    } finally {
      stopLoading();
    }
    populateTimeline(posts,domain);
  }

  document.getElementById("coda").style.display = "block";

}

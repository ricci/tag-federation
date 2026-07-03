// Mastodon API endpoints
const TAGS_ENDPOINT = "/api/v1/tags";

function checkHashtag(hashtag) {
  // TODO: Look up actual rules for hashtag; is it just that it can't contain whitespace or punctuation?
  // For now just strip leading # if it's there and make sure it's non-empty
  if (hashtag[0] == "#") {
    hashtag = hashtag.substring(1);
  }
  if (hashtag.length < 1) {
    throw "Empty hashtag"
  }
  return hashtag;
}

/* ---------- internals ---------- */
async function safeText(res) { try { return await res.text(); } catch { return ""; } }
async function resolveWebfingerHost(domain) {
  const url = `https://${domain}/.well-known/webfinger`;

  try {
    // Make a HEAD request without following redirects
    const resp = await fetch(url, { method: "HEAD", redirect: "manual" });

    // If there is a redirect location, extract its hostname
    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get("location");
      if (location) {
        const newHost = new URL(location, url).hostname;
        return newHost;
      }
    }

    // No redirect, return original
    return domain;
  } catch (e) {
    // On any error, return original
    return domain;
  }
}

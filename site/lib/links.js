// webLink returns url if it's a web address, or an empty string. Alerts are
// written elsewhere, so anything else, like a javascript: link, is dropped.
export function webLink(url) {
  try {
    // URL.canParse is newer than some of the phones this has to work on.
    return /^https?:$/.test(new URL(url).protocol) ? url : '';
  } catch {
    return '';
  }
}

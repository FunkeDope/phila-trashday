// copyField copies a text field's value, and reports whether it worked. If a
// browser won't let the page write to the clipboard, it selects the text and
// copies that, which older ones allow. If that fails too, the field is left
// showing with its text selected, to be copied by hand.
export async function copyField(field) {
  try {
    await navigator.clipboard.writeText(field.value);
    return true;
  } catch {
    // Denied, or there's no clipboard on a page that isn't secure.
  }
  const wasHidden = field.hidden;
  // Text in a hidden field can't be selected.
  field.hidden = false;
  field.focus();
  field.select();
  if (!document.execCommand('copy')) {
    return false;
  }
  field.blur();
  field.hidden = wasHidden;
  return true;
}

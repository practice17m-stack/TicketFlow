export function wrapPromptData(tag, text) {
  const closingTag = `</${tag}>`;
  const safeText = String(text).replaceAll(closingTag, "");

  return `<${tag}>\n${safeText}\n</${tag}>`;
}

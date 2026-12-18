// Custom CSS from the CMS is written into a <style> tag, so anything that could close the tag or pull in
// outside resources is removed first. Plain rules, variables, media queries and url() to your own files still work.
export function safeCss(input: unknown): string {
  if (typeof input !== 'string') return ''
  return input
    .replace(/<\/?\s*style[^>]*>/gi, '')
    .replace(/<!--|-->/g, '')
    .replace(/</g, '\\3c ')
    .replace(/@import[^;]*;?/gi, '')
    .replace(/expression\s*\(/gi, '(')
    .replace(/javascript:/gi, '')
    .replace(/url\(\s*['"]?\s*(https?:)?\/\/[^)]*\)/gi, 'none')
    .slice(0, 50_000)
}

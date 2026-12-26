/** Whether a link may be handed to the browser of the system. */
export function opensOutside(url: string): boolean {
  return URL.canParse(url) && new URL(url).protocol === 'https:';
}

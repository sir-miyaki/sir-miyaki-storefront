// A full page load after signing in, so every server page reads the new
// session cookie. Its own module so tests can replace it.
export function goTo(path: string): void {
  window.location.assign(path);
}

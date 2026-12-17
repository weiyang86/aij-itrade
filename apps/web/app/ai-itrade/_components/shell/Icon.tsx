import styles from "./shell.module.css";
/** Original static paths from frozen client prototype C3555–3595. */
const paths = {
  "apps": "<rect x=\"4\" y=\"4\" width=\"6\" height=\"6\" rx=\"1.4\"/><rect x=\"14\" y=\"4\" width=\"6\" height=\"6\" rx=\"1.4\"/><rect x=\"4\" y=\"14\" width=\"6\" height=\"6\" rx=\"1.4\"/><rect x=\"14\" y=\"14\" width=\"6\" height=\"6\" rx=\"1.4\"/>",
  "home": "<path d=\"M4 10.5 12 4l8 6.5V20H4z\"/><path d=\"M9 20v-7h6v7m-5-10h4\"/>",
  "marketing": "<path d=\"M4 12a8 8 0 0 1 5-7l3-2 3 2a8 8 0 0 1 5 7v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z\"/><path d=\"M12 9v5m-2 0h4\"/>",
  "trade": "<rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"2\"/><path d=\"M8 8h8m-6 0v4l2 2 2-2V8m-5 9h6\"/>",
  "analysis": "<rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"2\"/><path d=\"m7 15 3-4 3 2 3-5m-3 0h3v3\"/>",
  "chat": "<path d=\"M20 11a7.5 7.5 0 0 1-7.5 7.5H9l-5 2v-4a7.5 7.5 0 0 1 4.5-13h4A7.5 7.5 0 0 1 20 11Z\"/><path d=\"M8 11h.01m4 0h.01m4 0h.01\"/>",
  "settings": "<path d=\"m10 3-.8 2.3-2 .9-2.2-.8-2 3.4 1.8 1.5v3.3L3 15l2 3.5 2.3-.7 2 1 .7 2.2h4l.8-2.2 2-1 2.2.7 2-3.5-1.9-1.4v-3.3L21 8.8l-2-3.4-2.2.8-2-.9L14 3z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
  "search": "<circle cx=\"10.5\" cy=\"10.5\" r=\"6.2\"/><path d=\"m15 15 4.6 4.6\"/>",
  "knowledge": "<path d=\"M12 6v14a6 6 0 0 0-4-1.6H4V5h4a6 6 0 0 1 4 1m0 0a6 6 0 0 1 4-1h4v13.4h-4A6 6 0 0 0 12 20M7 9h2m6 0h2m-10 4h2m6 0h2\"/>",
  "database": "<ellipse cx=\"12\" cy=\"5.5\" rx=\"8\" ry=\"3\"/><path d=\"M4 5.5v13a8 3 0 0 0 16 0v-13M4 12a8 3 0 0 0 16 0\"/>",
  "bell": "<path d=\"M18 9a6 6 0 1 0-12 0c0 6-2 6-2 8h16c0-2-2-2-2-8m-8 10a2 2 0 0 0 4 0\"/>",
  "chevron-down": "<path d=\"m7 10 5 5 5-5\"/>",
  "globe": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3.5 12h17M12 3a13 13 0 0 1 0 18 13 13 0 0 1 0-18Z\"/>"
} as const;
export type ShellIconName = keyof typeof paths;
export function ShellIcon({ name }: { name: ShellIconName }) {
  return <span className={styles.icon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: paths[name] }} /></span>;
}

import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

/** Capture native handler elements inside React's real hook boundary for legacy view tests. */
export function captureRender(Component, props) {
  let output;
  function Capture() { output = Component(props); return null; }
  renderToStaticMarkup(React.createElement(Capture));
  return output;
}

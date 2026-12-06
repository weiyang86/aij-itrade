// Inspect a component's returned element under the real React server dispatcher.
// Tests that predate locale context previously invoked these components outside React.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
export function renderWithHooks(Component, props) {
  let result;
  function Probe() { result = Component(props); return null; }
  renderToStaticMarkup(React.createElement(Probe));
  return result;
}

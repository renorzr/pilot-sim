import {registerOffline} from './offline/client.js';
import './install.js';
import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
import "./styles.css";
import "./menu.css";
import "./touch.css";

const root = document.getElementById("root");
if (new URLSearchParams(location.search).get("history") === "kai-tak-1993") {
  import("./history/kai-tak/viewer.js").then(({ showKaiTak }) => showKaiTak(root))
    .catch(error => { root.textContent = error.message; });
} else {
  registerOffline();
  createRoot(root).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

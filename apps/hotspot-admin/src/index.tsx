import { render } from "@solidjs/web";

import App from "./App";
import "./styles.css";

// the turnkey build regenerates index.html without a mount node — create it
const root = document.createElement("div");
document.body.appendChild(root);
render(() => <App />, root);

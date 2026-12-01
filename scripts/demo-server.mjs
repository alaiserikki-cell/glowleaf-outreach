// Local copy of the app for recording: real AI, simulated email, local file store.
import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = { ...process.env, AGENTMAIL_API_KEY: "", AGENTMAIL_INBOX: "", DATABASE_URL: "", GMAIL_USER: "", GMAIL_APP_PASSWORD: "" };
spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "dev", "-p", "3600"], { env, stdio: "inherit", cwd: root });

// Release signing for the starter edition's updates (Dec 7 security pass). The owner's PC holds an Ed25519 private
// key in Pyrex's AppData folder (next to keys.json, never in a repo); make_starter.py signs each release's file list
// with it, and every starter checks that signature against the public key it was built with (os/edition.json →
// updateKey) before it installs anything. So even someone who could push to the update repo can't ship code.
//   node os/bridge/sign.mjs pub            → prints the public key (makes the key pair the first time)
//   node os/bridge/sign.mjs sign <file>    → prints the base64 signature of the file
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { keysFile } from "./keys.mjs";

const KEY = () => path.join(path.dirname(keysFile()), "release-signing.pem");
function privateKey() {
  const f = KEY();
  if (!fs.existsSync(f)) {
    const { privateKey: k } = crypto.generateKeyPairSync("ed25519");
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, k.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  }
  return crypto.createPrivateKey(fs.readFileSync(f));
}
export const publicKeyOf = (priv) => crypto.createPublicKey(priv).export({ type: "spki", format: "der" }).toString("base64");
export function verify(pubB64, data, sigB64) {
  try { const pub = crypto.createPublicKey({ key: Buffer.from(String(pubB64), "base64"), format: "der", type: "spki" });
    return crypto.verify(null, data, pub, Buffer.from(String(sigB64).trim(), "base64")); } catch { return false; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, file] = process.argv.slice(2);
  if (cmd === "pub") process.stdout.write(publicKeyOf(privateKey()) + "\n");
  else if (cmd === "sign" && file) process.stdout.write(crypto.sign(null, fs.readFileSync(file), privateKey()).toString("base64") + "\n");
  else { process.stderr.write("usage: node os/bridge/sign.mjs pub | sign <file>\n"); process.exit(2); }
}

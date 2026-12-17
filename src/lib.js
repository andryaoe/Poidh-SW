import { IPFS } from "./config.js";

// Klasifikasi akun dari bytecode, sebelum tanda tangan apa pun
export function classify(code) {
  if (!code || code === "0x") return "EOA";
  if (code.toLowerCase().startsWith("0xef0100")) return "EIP7702";
  return "CONTRACT"; // Safe / ERC-4337: PoidhV3 akan revert
}

export function cidFromUrl(url) {
  const m = url.match(/\/d\/([a-z0-9]+)/i);
  if (!m) throw new Error("URL draft tidak valid");
  return m[1];
}

export async function loadDraft(url) {
  const cid = cidFromUrl(url);
  const r = await fetch(IPFS + cid);
  if (!r.ok) throw new Error("Gagal ambil draft dari IPFS");
  return await r.json();
}

import { createPublicClient, http, encodeFunctionData, parseEther, toHex, formatEther } from "https://esm.sh/viem@2";
import { base } from "https://esm.sh/viem@2/chains";
import { classify, loadDraft } from "./lib.js";
import { CHAIN, POIDH, FRONTEND_OFFSET, WC_PROJECT_ID } from "./config.js";
import { ABI } from "./abi.js";

const $ = (id) => document.getElementById(id);
const log = (x) => (setTimeout(() => document.getElementById("out").scrollIntoView({block:"center"}), 50), $("out").textContent = typeof x === "string" ? x : JSON.stringify(x, (k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
const pub = createPublicClient({ chain: base, transport: http(CHAIN.rpc) });
const S = { account: null, kind: null };
window.S = S;

function needWallet() {
}
function needAccount() {
  if (!S.account) throw new Error("Connect wallet dulu.");
  if (S.kind === "CONTRACT")
    throw new Error("Akun ini contract wallet (Safe/4337). PoidhV3 akan revert (ContractsCannotCreateBounties). Gunakan akun 7702 / EOA.");
}
async function ensureBase() {
  try { await prov().request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN.hex }] }); }
  catch (e) { throw new Error("Pindah ke jaringan Base dulu: " + e.message); }
}
async function send(data, value = 0n) {
  needAccount(); await ensureBase();
  const tx = { from: S.account, to: POIDH, data };
  if (value > 0n) tx.value = toHex(value);
  // simulasi dulu, supaya revert terlihat sebelum tanda tangan
  await pub.call({ account: S.account, to: POIDH, data, value });
  log("Menunggu tanda tangan di wallet...");
  const hash = await prov().request({ method: "eth_sendTransaction", params: [tx] });
  log("Tx terkirim: " + hash + "\nMenunggu konfirmasi...");
  const rc = await pub.waitForTransactionReceipt({ hash });
  return { hash, rc };
}
const bountyIdFrom = (s) => {
  const m = String(s).match(/(\d+)\s*$/);
  if (!m) throw new Error("ID bounty tidak valid");
  const front = BigInt(m[1]);
  if (front < FRONTEND_OFFSET) throw new Error("ID lebih kecil dari offset; cek FRONTEND_OFFSET");
  return front - FRONTEND_OFFSET;
};

$("connect").onclick = async () => {
  try {
    await ensureProv();
    const [a] = await prov().request({ method: "eth_requestAccounts" });
    S.account = a;
    S.kind = classify(await pub.getCode({ address: a }));
    log({ account: a, type: S.kind,
      note: S.kind === "CONTRACT" ? "Contract wallet tidak bisa jadi issuer." : "Bisa jadi issuer langsung (NFT masuk ke alamat ini)." });
  } catch (e) { log("Error: " + e.message); }
};

$("verify").onclick = async () => {
  try {
    const min = await pub.readContract({ address: POIDH, abi: ABI, functionName: "MIN_BOUNTY_AMOUNT" });
    const nft = await pub.readContract({ address: POIDH, abi: ABI, functionName: "poidhNft" });
    const code = await pub.getCode({ address: POIDH });
    log({ contract: POIDH, hasCode: !!code && code !== "0x", MIN_BOUNTY_ETH: formatEther(min), poidhNft: nft });
  } catch (e) { log("Verify gagal: " + e.message); }
};

$("load").onclick = async () => {
  try {
    const d = await loadDraft($("url").value.trim());
    $("name").value = d.name || d.title || "";
    $("desc").value = d.description || d.desc || "";
    const amt = d.amount || d.value || d.ethAmount;
    if (amt) $("amount").value = String(amt);
    log({ draft_terbaca: d, catatan: "Cek isi kolom, lalu edit kalau nama field draft berbeda." });
  } catch (e) { log("Error: " + e.message); }
};

$("create").onclick = async () => {
  try {
    const name = $("name").value.trim(), desc = $("desc").value.trim();
    if (!name) throw new Error("Nama kosong");
    const value = parseEther($("amount").value.trim().replace(",", ".") || "0");
    if (value < 1000000000000000n) throw new Error("Minimum 0.001 ETH");
    const fn = $("mode").value === "open" ? "createOpenBounty" : "createSoloBounty";
    const data = encodeFunctionData({ abi: ABI, functionName: fn, args: [name, desc] });
    const { hash, rc } = await send(data, value);
    let front = "?";
    for (const l of rc.logs)
      if (l.address.toLowerCase() === POIDH.toLowerCase() && l.topics.length >= 2) {
        front = (BigInt(l.topics[1]) + FRONTEND_OFFSET).toString(); break;
      }
    log({ status: rc.status, tx: hash, issuer: S.account, bounty_id_frontend: front,
      link: front === "?" ? null : "https://poidh.xyz/base/bounty/" + front });
    if (front !== "?") $("bid").value = front;
  } catch (e) { log("Error: " + (e.shortMessage || e.message)); }
};

function renderClaims(claims, bid) {
  const box = $("list"); box.textContent = "";
  if (!claims.length) { box.textContent = "Belum ada klaim."; return; }
  for (const c of claims) {
    const d = document.createElement("div"); d.className = "card";
    const t = document.createElement("div");
    t.textContent = `Klaim #${c.id} | ${c.claimant} | ${c.accepted ? "DITERIMA" : "menunggu"}\n${c.name}`;
    t.style.whiteSpace = "pre-wrap";
    d.appendChild(t);
    const mk = (label, fn) => {
      const b = document.createElement("button"); b.textContent = label;
      b.onclick = async () => {
        try {
          const data = encodeFunctionData({ abi: ABI, functionName: fn, args: [bid, c.id] });
          const { hash, rc } = await send(data);
          log({ aksi: fn, claimId: c.id, status: rc.status, tx: hash });
        } catch (e) { log("Error: " + (e.shortMessage || e.message)); }
      };
      d.appendChild(b);
    };
    mk("Accept (solo)", "acceptClaim");
    mk("Submit for vote (open)", "submitClaimForVote");
    box.appendChild(d);
  }
}

$("claims").onclick = async () => {
  try {
    const bid = bountyIdFrom($("bid").value);
    const claims = await pub.readContract({ address: POIDH, abi: ABI, functionName: "getClaimsByBountyId", args: [bid, 0n] });
    renderClaims(claims, bid);
    log("Klaim dimuat: " + claims.length + " (ID klaim = ID on-chain)");
  } catch (e) { log("Error: " + (e.shortMessage || e.message)); }
};

$("resolve").onclick = async () => {
  try {
    const bid = bountyIdFrom($("bid").value);
    const { hash, rc } = await send(encodeFunctionData({ abi: ABI, functionName: "resolveVote", args: [bid] }));
    log({ aksi: "resolveVote", status: rc.status, tx: hash });
  } catch (e) { log("Error: " + (e.shortMessage || e.message)); }
};

// ---- Provider: wallet bawaan browser, atau WalletConnect sebagai cadangan ----
let P = window.ethereum || null;
function prov() { if (!P) throw new Error("Wallet belum terhubung"); return P; }
async function ensureProv() {
  if (P) return;
  log("Membuka WalletConnect...");
  const { EthereumProvider } = await import("https://esm.sh/@walletconnect/ethereum-provider@2");
  P = await EthereumProvider.init({
    projectId: WC_PROJECT_ID,
    chains: [8453],
    showQrModal: true,
    methods: ["eth_sendTransaction", "personal_sign"],
    metadata: { name: "poidh Smart Wallet", description: "poidh for smart wallets",
      url: location.origin, icons: [] },
  });
  await P.enable();
}

// ---- Status UI setelah connect ----
function showStatus() {
  const a = S.account;
  const st = document.getElementById("status");
  const btn = document.getElementById("connect");
  if (!a) { st.textContent = "Belum terhubung"; btn.textContent = "1. Connect wallet"; return; }
  const tipe = S.kind === "EIP7702" ? "Smart account (EIP-7702)"
    : S.kind === "EOA" ? "EOA biasa (belum smart account)"
    : "Contract wallet (tidak bisa jadi issuer)";
  st.textContent = "Terhubung: " + a.slice(0, 6) + "..." + a.slice(-4) + "\nTipe: " + tipe;
  st.style.whiteSpace = "pre-wrap";
  btn.textContent = "Terhubung \u2713 (tap untuk ganti)";
}
const _c = document.getElementById("connect").onclick;
document.getElementById("connect").onclick = async () => { await _c(); showStatus(); };

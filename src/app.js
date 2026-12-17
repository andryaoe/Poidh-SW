import { createPublicClient, http } from "https://esm.sh/viem@2";
import { base } from "https://esm.sh/viem@2/chains";
import { classify, loadDraft } from "./lib.js";
import { CHAIN } from "./config.js";

const $ = (id) => document.getElementById(id);
const log = (x) => ($("out").textContent = typeof x === "string" ? x : JSON.stringify(x, null, 2));
const pub = createPublicClient({ chain: base, transport: http(CHAIN.rpc) });
window.S = { draft: null, account: null, kind: null, pub };

$("load").onclick = async () => {
  try { S.draft = await loadDraft($("url").value.trim()); log(S.draft); }
  catch (e) { log("Error: " + e.message); }
};

$("connect").onclick = async () => {
  try {
    const [a] = await ethereum.request({ method: "eth_requestAccounts" });
    S.account = a;
    S.kind = classify(await pub.getCode({ address: a }));
    log({ account: a, type: S.kind,
      note: S.kind === "CONTRACT"
        ? "Contract wallet tidak bisa jadi issuer. Gunakan jalur batch ke akun 7702."
        : "Bisa jadi issuer langsung." });
  } catch (e) { log("Error: " + e.message); }
};

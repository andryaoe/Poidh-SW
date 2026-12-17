// Pemakaian: node scripts/verify.mjs <bountyIdFrontend> <issuer> "label=txhash,label=txhash"
import { createPublicClient, http, parseAbi } from "viem";
import { base } from "viem/chains";
import { writeFileSync } from "node:fs";
import { CHAIN, POIDH, FRONTEND_OFFSET } from "../src/config.js";
import { ABI } from "../src/abi.js";

const [front, issuer, txs = ""] = process.argv.slice(2);
if (!front || !issuer) { console.log("Pakai: node scripts/verify.mjs <idFrontend> <issuer> \"upgrade=0x..,create=0x..,claim=0x..,accept=0x..\""); process.exit(1); }

const pub = createPublicClient({ chain: base, transport: http(CHAIN.rpc) });
const bid = BigInt(front) - FRONTEND_OFFSET;
const OWNER = parseAbi(["function ownerOf(uint256) view returns (address)"]);
const L = [];
const out = (s) => { console.log(s); L.push(s); };

out("# Bukti lifecycle (diverifikasi dari Base mainnet)\n");
out(`- Waktu verifikasi: ${new Date().toISOString()}`);
out(`- Kontrak PoidhV3: ${POIDH}`);
out(`- Bounty (frontend): https://poidh.xyz/base/bounty/${front} (on-chain id ${bid})`);
out(`- Issuer: ${issuer}\n`);

const code = await pub.getCode({ address: issuer });
const is7702 = !!code && code.toLowerCase().startsWith("0xef0100");
out(`## Tipe akun\n- Bytecode: \`${code || "0x"}\`\n- Smart account EIP-7702: **${is7702 ? "YA" : "TIDAK"}**` +
    (is7702 ? `\n- Delegasi ke: \`0x${code.slice(8)}\`` : "") + "\n");

out("## Transaksi");
for (const item of txs.split(",").filter(Boolean)) {
  const [label, hash] = item.split("=");
  try {
    const [tx, rc] = await Promise.all([pub.getTransaction({ hash }), pub.getTransactionReceipt({ hash })]);
    out(`- **${label}**: [${hash}](https://basescan.org/tx/${hash}) | status ${rc.status} | blok ${rc.blockNumber} | from ${tx.from} | type ${tx.type}`);
  } catch (e) { out(`- **${label}**: ${hash} | GAGAL dibaca (${e.shortMessage || e.message})`); }
}

out("\n## Klaim dan NFT");
const claims = await pub.readContract({ address: POIDH, abi: ABI, functionName: "getClaimsByBountyId", args: [bid, 0n] });
const nft = await pub.readContract({ address: POIDH, abi: ABI, functionName: "poidhNft" });
out(`- Kontrak NFT: ${nft}`);
let ok = false;
for (const c of claims) {
  out(`- Klaim ${c.id}: claimant ${c.claimant} | accepted: ${c.accepted}`);
  if (c.accepted) {
    try {
      const owner = await pub.readContract({ address: nft, abi: OWNER, functionName: "ownerOf", args: [c.id] });
      const same = owner.toLowerCase() === issuer.toLowerCase();
      out(`  - ownerOf(${c.id}) = ${owner} -> **${same ? "SAMA dengan issuer (NFT sampai di smart wallet)" : "BEDA dari issuer"}**`);
      ok = ok || same;
    } catch (e) { out(`  - ownerOf(${c.id}) gagal: ${e.shortMessage || e.message} (token id mungkin bukan claim id, cek Basescan)`); }
  }
}
out(`\n## Kesimpulan\n${ok ? "NFT pemenang berada di alamat issuer (smart wallet)." : "Belum terbukti: tidak ada klaim diterima, atau pemilik NFT berbeda."}`);
writeFileSync("proof/PROOF.md", L.join("\n") + "\n");
console.log("\nTersimpan: proof/PROOF.md");

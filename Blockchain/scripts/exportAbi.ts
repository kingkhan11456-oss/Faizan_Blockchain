import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const CONTRACTS = [
  { name: "UserAuth", source: "UserAuth.sol" },
  { name: "KYC", source: "KYCprocess.sol" },
  { name: "GreenCreditToken", source: "GreenCreditToken.sol" },
  { name: "Emission", source: "Emission.sol" },
];

async function exportAbis() {
  const abiDir = path.join(__dirname, "..", "dapp", "src", "lib", "abi");
  await mkdir(abiDir, { recursive: true });

  for (const contract of CONTRACTS) {
    const artifactPath = path.join(
      __dirname,
      "..",
      "artifacts",
      "contracts",
      contract.source,
      `${contract.name}.json`,
    );

    const artifactRaw = await readFile(artifactPath, "utf-8");
    const artifact = JSON.parse(artifactRaw);

    const abiOut = path.join(abiDir, `${contract.name}.json`);
    await writeFile(abiOut, JSON.stringify(artifact.abi, null, 2));
    console.log(`✅ Exported ABI for ${contract.name}`);
  }
}

exportAbis().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});


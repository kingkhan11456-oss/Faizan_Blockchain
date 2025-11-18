import { ethers, network } from "hardhat";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

async function main() {
  const [deployer] = await ethers.getSigners();

  console.log(`🚀 Deploying contracts with: ${deployer.address}`);

  const userAuth = await ethers.deployContract("UserAuth");
  await userAuth.waitForDeployment();
  console.log(`UserAuth -> ${await userAuth.getAddress()}`);

  const kyc = await ethers.deployContract("KYC");
  await kyc.waitForDeployment();
  console.log(`KYC -> ${await kyc.getAddress()}`);

  const greenCredit = await ethers.deployContract("GreenCreditToken", [
    ethers.parseEther("0.1"),
  ]);
  await greenCredit.waitForDeployment();
  console.log(`GreenCreditToken -> ${await greenCredit.getAddress()}`);

  const emission = await ethers.deployContract("Emission");
  await emission.waitForDeployment();
  console.log(`Emission -> ${await emission.getAddress()}`);

  // bootstrap government privilege for deployer so they can manage allowances
  const tx = await greenCredit.grantGovernmentPrivilege(deployer.address);
  await tx.wait();

  const payload = {
    network: network.name,
    updatedAt: new Date().toISOString(),
    contracts: {
      UserAuth: await userAuth.getAddress(),
      KYC: await kyc.getAddress(),
      GreenCreditToken: await greenCredit.getAddress(),
      Emission: await emission.getAddress(),
    },
  };

  const deploymentsPath = path.join(__dirname, "..", "deployments");
  mkdirSync(deploymentsPath, { recursive: true });
  const filePath = path.join(deploymentsPath, `${network.name}.json`);
  writeFileSync(filePath, JSON.stringify(payload, null, 2));
  console.log(`📦 Deployment manifest saved to ${filePath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});


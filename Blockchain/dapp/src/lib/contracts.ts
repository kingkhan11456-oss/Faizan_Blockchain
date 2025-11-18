import { ethers } from "ethers";
import userAuthAbi from "./abi/UserAuth.json";
import kycAbi from "./abi/KYC.json";
import tokenAbi from "./abi/GreenCreditToken.json";
import emissionAbi from "./abi/Emission.json";

const rawAddresses: Record<string, string | undefined> = {
  userAuth: process.env.NEXT_PUBLIC_USERAUTH_ADDRESS,
  kyc: process.env.NEXT_PUBLIC_KYC_ADDRESS,
  greenCredit: process.env.NEXT_PUBLIC_GREEN_CREDIT_ADDRESS,
  emission: process.env.NEXT_PUBLIC_EMISSION_ADDRESS,
};

function resolveAddress(key: keyof typeof rawAddresses): `0x${string}` {
  const value = rawAddresses[key];
  if (!value || !value.startsWith("0x")) {
    throw new Error(
      `Missing contract address for ${key}. Did you set it in .env.local?`,
    );
  }
  return value as `0x${string}`;
}

export const targetChainId = Number(
  process.env.NEXT_PUBLIC_TARGET_NETWORK_ID ?? 31337,
);

export const contractConfigs = {
  userAuth: { address: () => resolveAddress("userAuth"), abi: userAuthAbi },
  kyc: { address: () => resolveAddress("kyc"), abi: kycAbi },
  greenCredit: { address: () => resolveAddress("greenCredit"), abi: tokenAbi },
  emission: { address: () => resolveAddress("emission"), abi: emissionAbi },
};

export type ContractKey = keyof typeof contractConfigs;

export function getContract<T extends ethers.BaseContract = ethers.Contract>(
  key: ContractKey,
  signerOrProvider: ethers.Signer | ethers.Provider,
): T {
  const config = contractConfigs[key];
  return new ethers.Contract(
    config.address(),
    config.abi,
    signerOrProvider,
  ) as T;
}

export async function getBrowserProvider() {
  if (typeof window === "undefined" || !(window as any).ethereum) {
    throw new Error("MetaMask is not available in this environment.");
  }

  const provider = new ethers.BrowserProvider((window as any).ethereum);
  return provider;
}


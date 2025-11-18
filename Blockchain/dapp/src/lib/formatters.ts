import { ethers } from "ethers";

export function shortenAddress(value?: string, chars = 4) {
  if (!value) return "–";
  return `${value.slice(0, chars + 2)}...${value.slice(-chars)}`;
}

export function formatTokenAmount(value?: bigint | string | number) {
  if (value === undefined || value === null) return "0";
  try {
    const bigValue =
      typeof value === "bigint"
        ? value
        : typeof value === "string"
          ? BigInt(value)
          : BigInt(Math.floor(value));
    return Number(ethers.formatUnits(bigValue, 18)).toLocaleString(undefined, {
      maximumFractionDigits: 4,
    });
  } catch {
    return value.toString();
  }
}

export function formatEtherValue(value?: bigint | string) {
  if (!value) return "0";
  try {
    return Number(ethers.formatEther(value)).toLocaleString(undefined, {
      maximumFractionDigits: 4,
    });
  } catch {
    return value.toString();
  }
}


export type Role = "government" | "industry" | "individual" | "unregistered";

export type KycStatus = "Pending" | "Approved" | "Rejected" | "NotSubmitted";

export type IndustryProfile = {
  address: string;
  name: string;
  privilege: Role;
  authority: string;
  kycStatus: KycStatus;
  certificateUrl?: string;
  verifiedBy?: string;
  tokenBalance: string;
  allowance: string;
};

export type EmissionRecord = {
  id: number;
  wallet: string;
  carbon: string;
  date: string;
  fees: string;
};

export type MarketplaceListing = {
  id: number;
  seller: string;
  amount: number;
  price: string;
  isActive: boolean;
};


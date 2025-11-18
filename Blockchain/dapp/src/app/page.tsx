'use client';

import { useCallback, useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import clsx from "clsx";
import { useWallet } from "@/context/wallet-context";
import { getBrowserProvider, getContract } from "@/lib/contracts";
import {
  formatEtherValue,
  formatTokenAmount,
  shortenAddress,
} from "@/lib/formatters";
import type {
  EmissionRecord,
  IndustryProfile,
  KycStatus,
  MarketplaceListing,
  Role,
} from "@/lib/types";

type DashboardSnapshot = {
  profile?: IndustryProfile;
  industries: IndustryProfile[];
  emissions: EmissionRecord[];
  listings: MarketplaceListing[];
  tokenPrice: bigint;
};

const defaultSnapshot: DashboardSnapshot = {
  profile: undefined,
  industries: [],
  emissions: [],
  listings: [],
  tokenPrice: 0n,
};

const statusLookup: Record<number, KycStatus> = {
  0: "Pending",
  1: "Approved",
  2: "Rejected",
};

const SectionCard = ({
  title,
  subtitle,
  children,
  action,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) => (
  <section className="glass-panel p-6 lg:p-8">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
        {subtitle && (
          <p className="text-sm text-slate-300/80">{subtitle}</p>
        )}
      </div>
      {action}
    </div>
    <div className="divider my-6" />
    {children}
  </section>
);

const StatCard = ({
  label,
  value,
  helper,
}: {
  label: string;
  value: string;
  helper?: string;
}) => (
  <div className="glass-panel flex flex-col gap-1 rounded-2xl p-5">
    <p className="text-xs uppercase tracking-[0.2em] text-slate-400">{label}</p>
    <p className="text-2xl font-semibold">{value}</p>
    {helper && <p className="text-xs text-slate-400">{helper}</p>}
  </div>
);

export default function Home() {
  const { address, connect, signer, connecting, error: walletError } = useWallet();
  const [snapshot, setSnapshot] = useState<DashboardSnapshot>(defaultSnapshot);
  const [loading, setLoading] = useState(false);
  const [txMessage, setTxMessage] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const [registration, setRegistration] = useState({
    name: "",
    authority: "",
    privilege: "industry",
  });
  const [creditForm, setCreditForm] = useState({
    industry: "",
    allowance: "",
    grant: "",
    tokenPrice: "",
  });
  const [purchaseForm, setPurchaseForm] = useState({
    recipient: "",
    governmentWallet: "",
    amount: "",
  });
  const [listingForm, setListingForm] = useState({
    amount: "",
    price: "",
  });
  const [emissionForm, setEmissionForm] = useState({
    carbon: "",
    date: "",
    fee: "0.01",
  });
  const [certificateFile, setCertificateFile] = useState<File | null>(null);

  const role: Role =
    snapshot.profile?.privilege ?? (address ? "unregistered" : "unregistered");

  const pendingCertificates = useMemo(
    () =>
      snapshot.industries.filter(
        (item) => item.kycStatus === "Pending" && item.certificateUrl,
      ),
    [snapshot.industries],
  );

  const personalEmissions = useMemo(() => {
    if (!address) return [];
    return snapshot.emissions.filter(
      (item) => item.wallet.toLowerCase() === address.toLowerCase(),
    );
  }, [snapshot.emissions, address]);

  const aggregatedEmissions = useMemo(() => {
    const map = new Map<string, number>();
    snapshot.emissions.forEach((entry) => {
      const current = map.get(entry.wallet) ?? 0;
      const parsed = Number(entry.carbon) || 0;
      map.set(entry.wallet, current + parsed);
    });
    return Array.from(map.entries());
  }, [snapshot.emissions]);

  const loadSnapshot = useCallback(async () => {
    if (!address) {
      setSnapshot(defaultSnapshot);
      return;
    }

    try {
      setLoading(true);
      const provider =
        signer?.provider ??
        ((await getBrowserProvider()) as ethers.Provider);
      const userAuth = getContract("userAuth", provider);
      const kyc = getContract("kyc", provider);
      const token = getContract("greenCredit", provider);
      const emission = getContract("emission", provider);

      const [userRaw, certRaw, balance, allowance, tokenPrice, certificateCount, listingCount, emissionCount] =
        await Promise.all([
          userAuth.Users(address),
          kyc.certificates(address),
          token.balanceOf(address),
          token.IndustryAllowance(address),
          token.tokenPrice(),
          kyc.certificateCount(),
          token.listingCount(),
          emission.dataCount(),
        ]);

      const currentProfile: IndustryProfile | undefined = userRaw.name
        ? {
            address,
            name: userRaw.name,
            privilege: (userRaw.privilege.toLowerCase() || "unregistered") as Role,
            authority: userRaw.authority,
            kycStatus:
              statusLookup[Number(certRaw.status)] ?? "NotSubmitted",
            certificateUrl: certRaw.ipfsUrl,
            verifiedBy: certRaw.verifiedBy,
            tokenBalance: formatTokenAmount(balance),
            allowance: allowance.toString(),
          }
        : undefined;

      const industries: IndustryProfile[] = [];
      const totalCertificates = Number(certificateCount);
      for (let i = 0; i < totalCertificates; i++) {
        const industryAddress = await kyc.industries(i);
        if (!industryAddress || industryAddress === ethers.ZeroAddress) continue;
        const [kycRow, userRow, industryBalance, industryAllowance] =
          await Promise.all([
            kyc.certificates(industryAddress),
            userAuth.Users(industryAddress),
            token.balanceOf(industryAddress),
            token.IndustryAllowance(industryAddress),
          ]);
        industries.push({
          address: industryAddress,
          name: userRow.name || "Unregistered",
          privilege: (userRow.privilege.toLowerCase() ||
            "unregistered") as Role,
          authority: userRow.authority,
          kycStatus:
            statusLookup[Number(kycRow.status)] ?? "NotSubmitted",
          certificateUrl: kycRow.ipfsUrl,
          verifiedBy: kycRow.verifiedBy,
          tokenBalance: formatTokenAmount(industryBalance),
          allowance: industryAllowance.toString(),
        });
      }

      const listings: MarketplaceListing[] = [];
      for (let i = 0; i < Number(listingCount); i++) {
        const listing = await token.listings(i);
        listings.push({
          id: i,
          seller: listing.seller,
          amount: Number(listing.tokenAmount),
          price: listing.price.toString(),
          isActive: listing.isActive,
        });
      }

      const emissions: EmissionRecord[] = [];
      for (let i = 1; i <= Number(emissionCount); i++) {
        const row = await emission.emmis(i);
        if (!row.wallet_id || row.wallet_id === ethers.ZeroAddress) continue;
        emissions.push({
          id: i,
          wallet: row.wallet_id,
          carbon: row.carbon,
          date: row.date,
          fees: row.fees.toString(),
        });
      }

      setSnapshot({
        profile: currentProfile,
        industries,
        emissions,
        listings,
        tokenPrice: BigInt(tokenPrice),
      });
    } catch (err) {
      console.error(err);
      setTxMessage(
        err instanceof Error ? err.message : "Unable to load dashboard data.",
      );
    } finally {
      setLoading(false);
    }
  }, [address, signer]);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  const withTransaction = useCallback(
    async (
      label: string,
      callback: () => Promise<ethers.ContractTransactionResponse>,
    ) => {
      if (!signer) {
        setTxMessage("Connect your wallet to continue.");
        return;
      }
      try {
        setTxMessage(`⏳ ${label} pending...`);
        const tx = await callback();
        await tx.wait();
        setTxMessage(`✅ ${label} confirmed`);
        await loadSnapshot();
      } catch (error) {
        console.error(error);
        setTxMessage(
          error instanceof Error ? error.message : `Failed to ${label}`,
        );
      }
    },
    [signer, loadSnapshot],
  );

  const submitRegistration = async () => {
    if (!signer || !address) return;
    const userContract = getContract("userAuth", signer);
    await withTransaction("Save profile", () =>
      userContract.setUser(
        address,
        registration.name,
        registration.privilege,
        registration.authority,
      ),
    );
  };

  const submitCertificate = async () => {
    if (!signer || !certificateFile) {
      setTxMessage("Attach a certificate before uploading.");
      return;
    }
    try {
      setUploading(true);
      const formData = new FormData();
      formData.append("file", certificateFile);
      formData.append("name", certificateFile.name);
      const response = await fetch("/api/ipfs", {
        method: "POST",
        body: formData,
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "IPFS upload failed.");
      }
      const kyc = getContract("kyc", signer);
      await withTransaction("Submit KYC", () =>
        kyc.submitCertificate(payload.url),
      );
      setCertificateFile(null);
    } catch (error) {
      console.error(error);
      setTxMessage(
        error instanceof Error ? error.message : "KYC submission failed.",
      );
    } finally {
      setUploading(false);
    }
  };

  const verifyIndustry = async (industry: string, status: number) => {
    if (!signer) return;
    const kyc = getContract("kyc", signer);
    await withTransaction(
      status === 1 ? "Approve certificate" : "Reject certificate",
      () => kyc.verifyCertificate(industry, status),
    );
  };

  const grantCredits = async () => {
    if (!signer) return;
    if (!creditForm.industry || !creditForm.allowance || !creditForm.grant) {
      setTxMessage("Fill industry, allowance, and grant fields.");
      return;
    }
    let allowance: bigint;
    let grant: bigint;
    try {
      allowance = BigInt(creditForm.allowance);
      grant = BigInt(creditForm.grant);
    } catch {
      setTxMessage("Allowance and grant must be whole numbers.");
      return;
    }
    const token = getContract("greenCredit", signer);
    await withTransaction("Grant allowance", () =>
      token.initialAllowance(
        creditForm.industry,
        allowance,
        grant,
      ),
    );
  };

  const updateTokenPrice = async () => {
    if (!signer) return;
    if (!creditForm.tokenPrice) {
      setTxMessage("Enter a price per ton in ETH.");
      return;
    }
    const token = getContract("greenCredit", signer);
    await withTransaction("Update token price", () =>
      token.setTokenPrice(ethers.parseEther(creditForm.tokenPrice || "0")),
    );
  };

  const grantIndustryRole = async () => {
    if (!signer) return;
    if (!creditForm.industry) {
      setTxMessage("Provide an industry wallet address.");
      return;
    }
    const token = getContract("greenCredit", signer);
    await withTransaction("Grant industry privilege", () =>
      token.grantIndustryPrivilege(creditForm.industry),
    );
  };

  const purchaseFromGovernment = async () => {
    if (!signer || !address) return;
    if (!purchaseForm.governmentWallet) {
      setTxMessage("Provide the government treasury wallet.");
      return;
    }
    const token = getContract("greenCredit", signer);
    let amount: bigint;
    try {
      amount = BigInt(purchaseForm.amount);
    } catch {
      setTxMessage("Token amount must be a whole number.");
      return;
    }
    if (amount <= 0) {
      setTxMessage("Token amount must be greater than zero.");
      return;
    }
    const totalCost = snapshot.tokenPrice * amount;
    await withTransaction("Buy credits", () =>
      token.buyToken(
        purchaseForm.recipient || address,
        amount,
        purchaseForm.governmentWallet,
        {
          value: totalCost,
        },
      ),
    );
  };

  const listTokens = async () => {
    if (!signer) return;
    if (!listingForm.amount || !listingForm.price) {
      setTxMessage("Enter both amount and price for the listing.");
      return;
    }
    let amount: bigint;
    try {
      amount = BigInt(listingForm.amount);
    } catch {
      setTxMessage("Listing amount must be a whole number.");
      return;
    }
    const token = getContract("greenCredit", signer);
    await withTransaction("List credits", () =>
      token.listTokensForSale(
        amount,
        ethers.parseEther(listingForm.price || "0"),
      ),
    );
  };

  const buyListing = async (listing: MarketplaceListing) => {
    if (!signer) return;
    const token = getContract("greenCredit", signer);
    await withTransaction("Purchase listing", () =>
      token.buyTokensFromMarketpalce(listing.id, {
        value: BigInt(listing.price),
      }),
    );
  };

  const submitEmission = async () => {
    if (!signer || !address) return;
    if (!emissionForm.carbon || !emissionForm.date) {
      setTxMessage("Provide tonnage and reporting date.");
      return;
    }
    const emission = getContract("emission", signer);
    await withTransaction("Record emission", () =>
      emission.createEmissionData(
        address,
        emissionForm.carbon,
        emissionForm.date,
        {
          value: ethers.parseEther(emissionForm.fee || "0"),
        },
      ),
    );
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-8 px-4 py-10 lg:px-8">
      <header className="glass-panel relative overflow-hidden px-8 py-10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(52,211,153,0.25),_transparent_60%)]" />
        <div className="relative flex flex-col gap-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.4em] text-emerald-300">
                GreenLedger Platform
              </p>
              <h1 className="text-4xl font-semibold leading-snug md:text-5xl">
                Tokenized carbon governance for industries & regulators
              </h1>
            </div>
            <button
              onClick={address ? undefined : connect}
              disabled={connecting || !!address}
              className={clsx(
                "rounded-full px-6 py-3 text-sm font-semibold transition",
                address
                  ? "bg-emerald-400/10 text-emerald-200"
                  : "bg-emerald-400 text-slate-900 hover:bg-emerald-300",
              )}
            >
              {address
                ? shortenAddress(address)
                : connecting
                  ? "Connecting..."
                  : "Connect MetaMask"}
            </button>
          </div>
          <div className="glass-panel grid gap-4 rounded-2xl border border-white/5 bg-slate-900/30 p-4 text-sm text-slate-200 md:grid-cols-2">
            <div>Role: {role}</div>
            <div>
              KYC status:{" "}
              {snapshot.profile?.kycStatus ?? "Not submitted"}
            </div>
            <div>
              Token balance: {snapshot.profile?.tokenBalance ?? "0"} GCT
            </div>
            <div>
              Token price: {formatEtherValue(snapshot.tokenPrice)} ETH / ton
            </div>
          </div>
        </div>
      </header>

      {(walletError || txMessage) && (
        <div className="glass-panel border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100">
          {walletError || txMessage}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Registered Industries"
          value={snapshot.industries.length.toString()}
          helper="KYC submissions stored on-chain"
        />
        <StatCard
          label="Active Listings"
          value={
            snapshot.listings.filter((listing) => listing.isActive).length.toString()
          }
          helper="Marketplace supply"
        />
        <StatCard
          label="Emission Records"
          value={snapshot.emissions.length.toString()}
          helper="Historical tonnage updates"
        />
        <StatCard
          label="Pending Certificates"
          value={pendingCertificates.length.toString()}
          helper="Awaiting government review"
        />
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <SectionCard
          title="Industry registration"
          subtitle="Register your organization and publish compliance data."
        >
          <div className="flex flex-col gap-4">
            <label className="text-sm text-slate-300">
              Legal name
              <input
                value={registration.name}
                onChange={(event) =>
                  setRegistration((prev) => ({
                    ...prev,
                    name: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white outline-none focus:border-emerald-300"
              />
            </label>
            <label className="text-sm text-slate-300">
              Supervising authority
              <input
                value={registration.authority}
                onChange={(event) =>
                  setRegistration((prev) => ({
                    ...prev,
                    authority: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white outline-none focus:border-emerald-300"
              />
            </label>
            <label className="text-sm text-slate-300">
              Role
              <select
                value={registration.privilege}
                onChange={(event) =>
                  setRegistration((prev) => ({
                    ...prev,
                    privilege: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white outline-none focus:border-emerald-300"
              >
                <option value="industry">Industry</option>
                <option value="government">Government</option>
                <option value="individual">Individual</option>
              </select>
            </label>
            <button
              onClick={submitRegistration}
              className="rounded-xl bg-emerald-400/90 px-4 py-3 text-center font-semibold text-slate-900 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:bg-slate-600"
              disabled={!address}
            >
              Save profile on-chain
            </button>
          </div>
        </SectionCard>

        <SectionCard
          title="KYC & certification"
          subtitle="Upload compliance packets to IPFS and share immutable proofs."
        >
          <div className="flex flex-col gap-4">
            <label className="text-sm text-slate-300">
              Upload certificate (PDF/ZIP)
              <input
                type="file"
                accept=".pdf,.zip,.doc,.jpg,.png"
                onChange={(event) =>
                  setCertificateFile(event.target.files?.[0] ?? null)
                }
                className="mt-2 block w-full text-sm text-slate-200 file:mr-4 file:rounded-lg file:border-0 file:bg-emerald-400/20 file:px-4 file:py-2 file:text-sm file:text-emerald-100"
              />
            </label>
            <p className="text-sm text-slate-400">
              Current status:{" "}
              <span className="font-semibold text-emerald-200">
                {snapshot.profile?.kycStatus ?? "Not submitted"}
              </span>
            </p>
            <button
              onClick={submitCertificate}
              disabled={!certificateFile || uploading}
              className="rounded-xl bg-white/10 px-4 py-3 font-semibold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:bg-slate-700"
            >
              {uploading ? "Uploading..." : "Submit for verification"}
            </button>
            {snapshot.profile?.certificateUrl && (
              <a
                href={snapshot.profile.certificateUrl}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-emerald-300 underline"
              >
                View last uploaded certificate
              </a>
            )}
          </div>
        </SectionCard>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <SectionCard
          title="Government console"
          subtitle="Review applications and assign carbon credit allowances."
          action={
            role === "government" && (
              <span className="rounded-full bg-emerald-400/10 px-3 py-1 text-xs text-emerald-200">
                Government mode
              </span>
            )
          }
        >
          {role !== "government" ? (
            <p className="text-sm text-slate-400">
              Connect with a government-designated wallet to unlock verification
              controls.
            </p>
          ) : (
            <div className="flex flex-col gap-6">
              <div>
                <h4 className="mb-2 font-semibold">Pending approvals</h4>
                <div className="flex flex-col gap-3">
                  {pendingCertificates.length === 0 && (
                    <p className="text-sm text-slate-400">
                      All certificates are up to date.
                    </p>
                  )}
                  {pendingCertificates.map((item) => (
                    <div
                      key={item.address}
                      className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 p-4"
                    >
                      <div className="text-sm font-semibold">
                        {item.name} ({shortenAddress(item.address)})
                      </div>
                      <a
                        href={item.certificateUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-emerald-300 underline"
                      >
                        View IPFS certificate
                      </a>
                      <div className="flex gap-3">
                        <button
                          onClick={() => verifyIndustry(item.address, 1)}
                          className="flex-1 rounded-lg bg-emerald-400/80 px-3 py-2 text-sm font-semibold text-slate-900"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => verifyIndustry(item.address, 2)}
                          className="flex-1 rounded-lg border border-rose-400/50 px-3 py-2 text-sm font-semibold text-rose-200"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="divider" />
              <div className="grid gap-4 md:grid-cols-2">
                <label className="text-sm text-slate-300">
                  Industry wallet
                  <input
                    value={creditForm.industry}
                    onChange={(event) =>
                      setCreditForm((prev) => ({
                        ...prev,
                        industry: event.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white"
                  />
                </label>
                <label className="text-sm text-slate-300">
                  Max allowance (tons)
                  <input
                    value={creditForm.allowance}
                    onChange={(event) =>
                      setCreditForm((prev) => ({
                        ...prev,
                        allowance: event.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white"
                  />
                </label>
                <label className="text-sm text-slate-300">
                  Initial credit grant
                  <input
                    value={creditForm.grant}
                    onChange={(event) =>
                      setCreditForm((prev) => ({
                        ...prev,
                        grant: event.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white"
                  />
                </label>
                <label className="text-sm text-slate-300">
                  Token price (ETH)
                  <input
                    value={creditForm.tokenPrice}
                    onChange={(event) =>
                      setCreditForm((prev) => ({
                        ...prev,
                        tokenPrice: event.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white"
                  />
                </label>
              </div>
              <div className="flex flex-col gap-3 md:flex-row">
                <button
                  onClick={grantCredits}
                  className="flex-1 rounded-xl bg-emerald-500/90 px-4 py-3 font-semibold text-slate-900"
                >
                  Grant allowance
                </button>
                <button
                  onClick={updateTokenPrice}
                  className="flex-1 rounded-xl border border-white/30 px-4 py-3 font-semibold text-white"
                >
                  Update token price
                </button>
                <button
                  onClick={grantIndustryRole}
                  className="flex-1 rounded-xl border border-emerald-400/40 px-4 py-3 font-semibold text-emerald-200"
                >
                  Enable marketplace access
                </button>
              </div>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Trading & marketplace"
          subtitle="Industries can buy from the government desk or peer-to-peer listings."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <label className="text-sm text-slate-300">
              Recipient wallet
              <input
                value={purchaseForm.recipient}
                onChange={(event) =>
                  setPurchaseForm((prev) => ({
                    ...prev,
                    recipient: event.target.value,
                  }))
                }
                placeholder={address}
                className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white"
              />
            </label>
            <label className="text-sm text-slate-300">
              Government treasury wallet
              <input
                value={purchaseForm.governmentWallet}
                onChange={(event) =>
                  setPurchaseForm((prev) => ({
                    ...prev,
                    governmentWallet: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white"
              />
            </label>
            <label className="text-sm text-slate-300">
              Token amount (tons)
              <input
                value={purchaseForm.amount}
                onChange={(event) =>
                  setPurchaseForm((prev) => ({
                    ...prev,
                    amount: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white"
              />
            </label>
            <label className="text-sm text-slate-300">
              List tokens (tons)
              <input
                value={listingForm.amount}
                onChange={(event) =>
                  setListingForm((prev) => ({
                    ...prev,
                    amount: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white"
              />
            </label>
            <label className="text-sm text-slate-300">
              Listing price (ETH)
              <input
                value={listingForm.price}
                onChange={(event) =>
                  setListingForm((prev) => ({
                    ...prev,
                    price: event.target.value,
                  }))
                }
                className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white"
              />
            </label>
          </div>
          <div className="mt-4 flex flex-col gap-3 md:flex-row">
            <button
              onClick={purchaseFromGovernment}
              className="flex-1 rounded-xl bg-white/90 px-4 py-3 font-semibold text-slate-900"
            >
              Buy from government
            </button>
            <button
              onClick={listTokens}
              className="flex-1 rounded-xl border border-white/20 px-4 py-3 font-semibold"
            >
              List on marketplace
            </button>
          </div>
          <div className="divider my-6" />
          <h4 className="mb-3 text-sm font-semibold uppercase tracking-[0.3em] text-slate-400">
            Active listings
          </h4>
          <div className="flex flex-col gap-3">
            {snapshot.listings.every((listing) => !listing.isActive) && (
              <p className="text-sm text-slate-400">No live listings yet.</p>
            )}
            {snapshot.listings
              .filter((listing) => listing.isActive)
              .map((listing) => (
                <div
                  key={listing.id}
                  className="flex flex-col gap-2 rounded-xl border border-white/10 bg-black/30 p-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-400">
                        Seller
                      </div>
                      <div className="font-semibold">
                        {shortenAddress(listing.seller)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-400">
                        Amount
                      </div>
                      <div className="font-semibold">
                        {listing.amount} tons
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-400">
                        Price
                      </div>
                      <div className="font-semibold">
                        {formatEtherValue(listing.price)} ETH
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => buyListing(listing)}
                    className="rounded-lg bg-emerald-400/20 px-3 py-2 text-sm font-semibold text-emerald-100"
                  >
                    Purchase listing
                  </button>
                </div>
              ))}
          </div>
        </SectionCard>
      </div>

      <section className="glass-panel p-6 lg:p-8">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="text-lg font-semibold">Emission intelligence</h3>
            <p className="text-sm text-slate-400">
              Log every tonne emitted and keep regulators updated in real time.
            </p>
          </div>
          <button
            onClick={submitEmission}
            className="rounded-full bg-emerald-500/80 px-6 py-2 text-sm font-semibold text-slate-900"
          >
            Record emission
          </button>
        </div>
        <div className="divider my-6" />
        <div className="grid gap-4 md:grid-cols-3">
          <label className="text-sm text-slate-300">
            Tonnage emitted
            <input
              value={emissionForm.carbon}
              onChange={(event) =>
                setEmissionForm((prev) => ({
                  ...prev,
                  carbon: event.target.value,
                }))
              }
              placeholder="e.g. 12.5"
              className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white"
            />
          </label>
          <label className="text-sm text-slate-300">
            Reporting date
            <input
              type="date"
              value={emissionForm.date}
              onChange={(event) =>
                setEmissionForm((prev) => ({
                  ...prev,
                  date: event.target.value,
                }))
              }
              className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white"
            />
          </label>
          <label className="text-sm text-slate-300">
            Fee (ETH)
            <input
              value={emissionForm.fee}
              onChange={(event) =>
                setEmissionForm((prev) => ({
                  ...prev,
                  fee: event.target.value,
                }))
              }
              className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white"
            />
          </label>
        </div>
        <div className="divider my-6" />
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-[0.3em] text-slate-400">
              My emissions
            </h4>
            <div className="flex max-h-72 flex-col gap-3 overflow-y-auto pr-2">
              {personalEmissions.length === 0 && (
                <p className="text-sm text-slate-400">
                  Log emissions to build your compliance record.
                </p>
              )}
              {personalEmissions.map((record) => (
                <div
                  key={record.id}
                  className="rounded-xl border border-white/5 bg-white/5 p-4 text-sm"
                >
                  <div className="flex justify-between">
                    <span>{record.carbon} tons</span>
                    <span className="text-slate-400">{record.date}</span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Fee: {formatEtherValue(record.fees)} ETH
                  </p>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold uppercase tracking-[0.3em] text-slate-400">
              Network intelligence
            </h4>
            <div className="flex max-h-72 flex-col gap-3 overflow-y-auto pr-2">
              {aggregatedEmissions.map(([wallet, total]) => (
                <div
                  key={wallet}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 p-4 text-sm"
                >
                  <div>
                    <div className="font-semibold">
                      {shortenAddress(wallet)}
                    </div>
                    <p className="text-xs text-slate-400">
                      Total tons emitted
                    </p>
                  </div>
                  <div className="text-emerald-300 text-lg font-bold">
                    {total.toFixed(2)}
                  </div>
                </div>
              ))}
              {aggregatedEmissions.length === 0 && (
                <p className="text-sm text-slate-400">
                  No emission data recorded yet.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      <SectionCard
        title="Industry registry"
        subtitle="Track every participant with wallet, KYC status, tokens, and allowances."
      >
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-[0.3em] text-slate-400">
                <th className="pb-3">Industry</th>
                <th className="pb-3">Role</th>
                <th className="pb-3">KYC</th>
                <th className="pb-3">Tokens</th>
                <th className="pb-3">Allowance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {snapshot.industries.map((row) => (
                <tr key={row.address} className="text-slate-200">
                  <td className="py-3">
                    <div className="font-semibold">{row.name}</div>
                    <div className="text-xs text-slate-400">
                      {shortenAddress(row.address)}
                    </div>
                  </td>
                  <td className="py-3 capitalize">{row.privilege}</td>
                  <td className="py-3">{row.kycStatus}</td>
                  <td className="py-3">{row.tokenBalance} GCT</td>
                  <td className="py-3">{row.allowance} tons</td>
                </tr>
              ))}
              {snapshot.industries.length === 0 && (
                <tr>
                  <td className="py-6 text-center text-slate-400" colSpan={5}>
                    No industries registered yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {loading && (
        <div className="text-center text-sm text-slate-400">
          Refreshing on-chain data...
        </div>
      )}
    </main>
  );
}

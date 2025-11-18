# GreenLedger Carbon Market Stack

This workspace bundles the full smart-contract + frontend stack that powers the GreenLedger onboarding experience:

- **Smart contracts** – `UserAuth`, `KYC`, `GreenCreditToken`, and `Emission` inside the `contracts/` folder.
- **Hardhat tooling** – scripts to deploy, export ABIs, and share manifests across the stack.
- **Next.js dapp (`dapp/`)** – a Tailwind-styled dashboard that lets industries register, submit KYC to IPFS, trade/sell carbon credits, and publish emission data while governments verify and monitor the network.

## Prerequisites

- Node 18+
- MetaMask for interacting with the UI
- An IPFS API token (we use [nft.storage](https://nft.storage/) by default)

## Project layout

```
Blockchain/
├── contracts/                # Solidity sources supplied by the user
├── scripts/
│   ├── deploy.ts             # Deploys all contracts + writes deployments/<network>.json
│   └── exportAbi.ts          # Copies ABIs into dapp/src/lib/abi
├── deployments/              # Filled after running the deploy script
├── dapp/                     # Next.js frontend
└── README.md                 # (you are here)
```

## Environment variables

| File | Purpose |
|------|---------|
| `env.example` (root) | `SEPOLIA_RPC_URL`, `PRIVATE_KEY`, `ETHERSCAN_API_KEY` for Hardhat |
| `dapp/env.example` | Contract addresses + `NFT_STORAGE_TOKEN` for the frontend |

Copy each file to `.env` / `.env.local`, fill in the blanks, and never commit the secrets.

## Setup & workflow

1. **Install dependencies**

   ```bash
   cd /home/ubuntu/Desktop/Blockchain
   npm install            # installs hardhat + deps

   cd /home/ubuntu/Desktop/Blockchain/dapp
   npm install            # install Next.js deps (run when you need node_modules locally)
   ```

2. **Compile contracts**

   ```bash
   cd /home/ubuntu/Desktop/Blockchain
   npx hardhat compile
   ```

   > ℹ️ Hardhat downloads the Solidity compiler on first run. If the download is blocked on a restricted network, try again when you have internet access or manually pull the compiler into `~/.cache/hardhat-nodejs`.

3. **Deploy + export ABIs**

   ```bash
   npx hardhat run scripts/deploy.ts --network localhost
   npm run export-abi
   ```

   The deploy script writes `deployments/<network>.json`. Copy those addresses into `dapp/.env.local` so the Next.js app knows where to point.

4. **Run the local stack**

   ```bash
   # Terminal A – start a local Hardhat node
   npx hardhat node

   # Terminal B – deploy to localhost (writes fresh manifest)
   npx hardhat run scripts/deploy.ts --network localhost

   # Terminal C – start the dapp
   cd dapp && npm run dev
   ```

5. **Using IPFS uploads**

   - Generate an API token at [nft.storage](https://nft.storage/).
   - Add it as `NFT_STORAGE_TOKEN` inside `dapp/.env.local`.
   - The frontend calls `/api/ipfs`, which streams the uploaded certificate to nft.storage and returns a public gateway URL that is persisted on-chain via the `KYC` contract.

## Frontend tour

The dashboard is split into role-aware sections:

- **Industry onboarding** – register via `UserAuth.setUser`, upload certificates to IPFS, view live KYC status, and see allowance/balances fetched from `GreenCreditToken`.
- **Government console** – review pending KYC submissions, approve/reject via `KYC.verifyCertificate`, grant industry privileges (`grantIndustryPrivilege`), seed allowances, and set the global token price.
- **Trading hub** – industries can buy directly from the government desk (`buyToken`) or list/purchase credits peer-to-peer via the marketplace functions.
- **Emission intelligence** – industries pay the fee and log records through `Emission.createEmissionData`; governments can see the aggregate view while wallet owners see their personal history.
- **Registry table** – live snapshot of wallet, role, KYC status, balances, and allowances for every industry that has submitted paperwork.

Everything is wired through MetaMask using `ethers.js` with custom hooks. Transaction status is surfaced inside the UI, and every success triggers an automatic data refresh through the read-only provider.

## Testing ideas

- `npx hardhat test` (add your tests inside `test/`).
- Manual happy-path:
  1. Start Hardhat network and deploy contracts.
  2. Connect MetaMask (wallet 1 as government) and approve a certificate.
  3. Switch to another wallet (industry), register, upload certificate, wait for approval, buy credits, and record emissions.
  4. Confirm emissions + balances update both on-chain (via Hardhat console) and in the UI dashboard.

## Troubleshooting

- **Compiler download fails** – run `npx hardhat compile --show-stack-traces` to confirm network access. If outbound traffic is blocked, download `soljson` manually and place it inside Hardhat’s cache.
- **MetaMask wrong network** – the app enforces `NEXT_PUBLIC_TARGET_NETWORK_ID` (defaults to 31337). Switch MetaMask to match or update the env value.
- **IPFS errors** – ensure the token is valid and that your nft.storage account still has quota. The API route returns a descriptive message that bubbles up inside the UI banner.

Happy building 🌱
